import uuid
import requests as http_requests

import jwt
from jwt import PyJWKClient

from django.db import transaction

from rest_framework import mixins, viewsets, permissions, status
from rest_framework.response import Response
from rest_framework.decorators import action
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken

from google.oauth2 import id_token as google_id_token
from google.auth.transport import requests as google_requests

from apps.users.models import ChatSession, User
from apps.users.serializers import UserSerializer, TOKEN_LIMIT_FREE

import hashlib
import hmac
import logging
import os

from django.conf import settings
from django.db.models import F
from django.db.models.functions import Coalesce

logger = logging.getLogger(__name__)


def internal_usage_signature() -> str:
    """chatapi ile paylaşılan imza (chatapi: helper_functions.internal_usage_signature)."""
    return hmac.new(
        settings.SECRET_KEY.encode(), b"paceup-internal-token-usage", hashlib.sha256
    ).hexdigest()

GOOGLE_CLIENT_ID = os.environ.get("GOOGLE_CLIENT_ID", "")
GOOGLE_CLIENT_SECRET = os.environ.get("GOOGLE_CLIENT_SECRET", "")

# Sign in with Apple — iOS bundle ID, identity_token'ın "aud" claim'i bununla eşleşmeli.
APPLE_CLIENT_ID = os.environ.get("APPLE_CLIENT_ID", "")
APPLE_ISSUER = "https://appleid.apple.com"
APPLE_JWKS_URL = "https://appleid.apple.com/auth/keys"

# PyJWKClient Apple'ın public key'lerini kendi içinde cache'ler — modül yükünde
# bir kez kurulur, her istekte yeniden ağ çağrısı yapmaz.
_apple_jwk_client = PyJWKClient(APPLE_JWKS_URL)


class UserViewSet(mixins.CreateModelMixin, viewsets.GenericViewSet):
    """Kayıt (POST /users/) + /users/me ve action'lar.

    Liste/detay/güncelle/sil route'ları bilerek yok: ModelViewSet iken herhangi
    bir oturum açmış kullanıcı herkesi listeleyebiliyor, başkasının hesabını
    değiştirip silebiliyordu. Kullanıcı kendi hesabına yalnızca /me ile erişir.
    """
    queryset = User.objects.all()  # router basename için; erişim get_queryset ile
    serializer_class = UserSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        user = self.request.user
        if not user.is_authenticated:
            return User.objects.none()
        return User.objects.filter(pk=user.pk)

    def get_permissions(self):
        if self.action == 'create':
            return [permissions.AllowAny()]
        return super().get_permissions()

    def get_throttles(self):
        # Yalnızca kayıt sınırlı; /me ve diğer action'lar değil.
        self.throttle_scope = "auth" if self.action == "create" else None
        return super().get_throttles()

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()

        refresh = RefreshToken.for_user(user)
        response_data = serializer.data
        response_data['refresh'] = str(refresh)
        response_data['access'] = str(refresh.access_token)

        headers = self.get_success_headers(serializer.data)
        return Response(response_data, status=status.HTTP_201_CREATED, headers=headers)

    @action(detail=False, methods=['get', 'put', 'patch'], permission_classes=[permissions.IsAuthenticated])
    def me(self, request):
        user = request.user

        if request.method == 'GET':
            serializer = self.get_serializer(user)
            return Response(serializer.data)

        serializer = self.get_serializer(user, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)

    @action(detail=False, methods=['post'], permission_classes=[permissions.IsAuthenticated])
    def update_token_usage(self, request):
        """Eski istemci uyumluluğu: artık SAYMAZ, yalnızca güncel durumu döner.

        Kullanım eskiden istemcinin bildirdiği sayıyla artıyordu — bildirmeyen
        bir istemci (ör. curl) ücretsiz kotayı hiç bitirmiyordu. Sayım artık
        chatapi'den record_token_usage ile geliyor.
        """
        return self._token_usage_response(request.user)

    @action(detail=False, methods=['post'], permission_classes=[permissions.IsAuthenticated])
    def record_token_usage(self, request):
        """chatapi'nin sunucu tarafı kota sayımı. Yalnızca chatapi'nin bildiği
        imzayla (DJANGO_SECRET_KEY'den türetilmiş) kabul edilir."""
        signature = request.headers.get("X-PaceUp-Internal", "")
        if not hmac.compare_digest(signature, internal_usage_signature()):
            return Response(status=status.HTTP_403_FORBIDDEN)

        tokens_used = request.data.get("tokens_used", 0)
        if not isinstance(tokens_used, int) or tokens_used <= 0:
            return Response(
                {"error": "Geçersiz token sayısı"},
                status=status.HTTP_400_BAD_REQUEST
            )

        user = request.user
        if not user.is_premium:
            # F(): aynı kullanıcının eşzamanlı stream'leri birbirini ezmesin.
            User.objects.filter(pk=user.pk).update(
                total_tokens_used=Coalesce(F("total_tokens_used"), 0) + tokens_used
            )
            user.refresh_from_db(fields=["total_tokens_used"])
        return self._token_usage_response(user)

    def _token_usage_response(self, user):
        used = user.total_tokens_used or 0
        remaining = None if user.is_premium else max(0, TOKEN_LIMIT_FREE - used)
        can_use = True if user.is_premium else used < TOKEN_LIMIT_FREE

        return Response({
            "total_tokens_used": used if not user.is_premium else None,
            "remaining_tokens": remaining,
            "can_use_chat": can_use,
        })
    
    @action(detail=False, methods=['post'], permission_classes=[permissions.IsAuthenticated])
    def verify_purchase(self, request):
        """Frontend RevenueCat ile satın alma tamamladıktan sonra çağırır.

        RC webhook'u ile aynı anda gelebilir (race). select_for_update ile row lock
        alıyoruz; iki paralel sync birbirinin yazısını bozmaz, sırayla işlenir.
        """
        from apps.users.revenuecat import sync_user_from_revenuecat

        product_id = request.data.get("product_id") or None
        try:
            with transaction.atomic():
                user = User.objects.select_for_update().get(pk=request.user.pk)
                sync_user_from_revenuecat(user, product_id_hint=product_id)
        except Exception:
            logger.exception("verify_purchase failed for %s", request.user.id)
            return Response(
                {"error": "Satın alma doğrulanamadı."},
                status=status.HTTP_502_BAD_GATEWAY,
            )

        serializer = self.get_serializer(user)
        return Response(serializer.data)

    @action(detail=False, methods=['post'], permission_classes=[permissions.IsAuthenticated])
    def register_chat_session(self, request):
        """Frontend yeni bir AI chat thread'i başlatınca thread_id'yi user'a bağlar.

        Hesap silindiğinde bu thread_id'ler LangGraph saver tablolarından temizlenir
        (GDPR right-to-erasure). Admin'de kullanıcının sohbet sayısı görünür.

        Idempotent: aynı thread_id tekrar gönderilirse last_used_at güncellenir.
        """
        thread_id = request.data.get("thread_id")
        if not thread_id or not isinstance(thread_id, str):
            return Response(
                {"error": "thread_id zorunlu."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Başka kullanıcıya ait bir thread'i devralmak yasak: eskiden
        # update_or_create sahibi değiştiriyordu; devralan hesabını silince
        # gerçek sahibin sohbeti de siliniyordu.
        session, created = ChatSession.objects.get_or_create(
            thread_id=thread_id,
            defaults={"user": request.user},
        )
        if not created and session.user_id != request.user.id:
            return Response(
                {"error": "Bu sohbet başka bir kullanıcıya ait."},
                status=status.HTTP_403_FORBIDDEN,
            )
        if not created:
            session.save()  # last_used_at (auto_now) güncellensin
        return Response({"ok": True})

    @action(detail=False, methods=['delete'], permission_classes=[permissions.IsAuthenticated])
    def destroy_account(self, request):
        """Apple Guideline 5.1.1(v): kullanıcı hesabını uygulama içinden silebilmeli.

        Akış:
        1. Aktif premium varsa engelle (kullanıcı önce App Store'dan iptal etmeli)
        2. RC customer'ı sil (subscription history dahil)
        3. LangGraph checkpoint tablolarından thread'leri temizle
        4. Django user satırını sil — cascade ile programs/workouts/results/
           achievements/notifications/chat_sessions otomatik silinir
        """
        from apps.users.langgraph_cleanup import delete_threads
        from apps.users.revenuecat import delete_revenuecat_customer

        user = request.user
        user.check_premium_status()  # lazy refresh — webhook gecikmesi varsa RC'ye sor

        if user.is_premium:
            return Response(
                {
                    "error": "premium_active",
                    "message": (
                        "Aktif Premium aboneliğin var. Hesabını silmeden önce "
                        "App Store → Ayarlar → Apple ID → Abonelikler yolundan "
                        "PaceUp aboneliğini iptal etmen gerekiyor."
                    ),
                },
                status=status.HTTP_409_CONFLICT,
            )

        app_user_id = str(user.id)
        thread_ids = list(user.chat_sessions.values_list("thread_id", flat=True))

        # 1. RC customer sil. Hata olursa log'la ama hesap silmeyi durdurma —
        #    kullanıcı zaten premium değil, RC tarafında orphan kalsa kullanıcıya
        #    zarar yok. Manual cleanup ile çözülür.
        try:
            delete_revenuecat_customer(app_user_id)
        except Exception:
            import logging
            logging.getLogger(__name__).exception(
                "RC customer delete failed for %s — proceeding with account deletion",
                app_user_id,
            )

        # 2. LangGraph thread cleanup (best-effort, kendi içinde hata yutar)
        delete_threads(thread_ids)

        # 3. Profil fotoğrafı S3'te kalmasın (best-effort; hata silmeyi durdurmaz)
        if user.profile_image:
            try:
                user.profile_image.delete(save=False)
            except Exception:
                logger.exception("Profile image delete failed for %s", app_user_id)

        # 4. Django tarafı tek transaction: RC webhook ham payload'ları (PII)
        #    user'a FK ile bağlı değil, cascade'e girmiyor — ayrıca silinir.
        #    user.delete() cascade ile programs/workouts/results/achievements/
        #    notifications/chat_sessions'ı siler.
        from apps.users.models import RevenueCatWebhookEvent
        with transaction.atomic():
            RevenueCatWebhookEvent.objects.filter(app_user_id=app_user_id).delete()
            user.delete()

        return Response({"ok": True}, status=status.HTTP_200_OK)

    @action(detail=False, methods=['post'], permission_classes=[permissions.IsAuthenticated])
    def register_push_token(self, request):
        """Expo push token'ını kullanıcıya bağla (cihaz değişikliğinde günceller)."""
        push_token = request.data.get("push_token")

        if not push_token or not isinstance(push_token, str):
            return Response(
                {"error": "push_token gerekli."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not push_token.startswith("ExponentPushToken[") and not push_token.startswith("ExpoPushToken["):
            return Response(
                {"error": "Geçersiz Expo push token formatı."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        user = request.user
        user.push_token = push_token
        user.save(update_fields=["push_token"])

        return Response({"success": True, "push_token": push_token})


def social_sign_in(email, first_name, last_name):
    """Google/Apple girişi için kullanıcıyı bulur ya da oluşturur, token döner.

    Hesaplar e-postayla eşleşiyor ve e-postayla kayıt doğrulamasız. Sağlayıcı
    e-postanın sahibini kanıtladığında, mevcut hesapta kayıtla konmuş bir şifre
    varsa (ya da kayıt şifresiz kalmışsa) o şifre ve önceki tüm token'lar
    iptal edilir: adresi önceden kaydeden biri hesapta kalamaz. Bedeli: e-posta
    ile kayıt olup sonra Google/Apple kullanan kişi şifreli girişi kaybeder ve
    diğer cihazlarından çıkar; sosyal girişle devam eder.
    """
    user, created = User.objects.get_or_create(
        email=email,
        # username verilmez: User.save() boşsa üretip çakışmayı çözüyor.
        # Burada verilince o kontrol atlanıyor, john@icloud.com girişi
        # john@gmail.com varken IntegrityError (500) veriyordu.
        defaults={
            "first_name": first_name,
            "last_name": last_name,
            "password": uuid.uuid4().hex,
        },
    )
    if created:
        user.set_unusable_password()
        user.save(update_fields=["password"])
    elif user.has_usable_password() and not user.is_staff:
        # Staff/admin hesapları kayıt formuyla oluşamaz (createsuperuser/admin);
        # sahibi uygulamaya aynı e-postayla Google'la girince admin şifresi
        # iptal olmasın.
        user.set_unusable_password()
        user.revoke_tokens()
        user.save(update_fields=["password", "tokens_valid_after"])
        logger.info("Social sign-in took over e-mail account %s; old password and tokens revoked", user.id)

    refresh = RefreshToken.for_user(user)
    return Response({
        "access": str(refresh.access_token),
        "refresh": str(refresh),
        "created": created,
    })


class GoogleSignInView(APIView):
    permission_classes = [permissions.AllowAny]
    throttle_scope = "auth"

    def post(self, request):
        code = request.data.get("code")
        redirect_uri = request.data.get("redirect_uri")
        id_token_str = request.data.get("id_token")

        # Code flow: code + redirect_uri geldiyse token exchange yap
        if code:
            if not redirect_uri:
                return Response({"error": "redirect_uri gerekli."}, status=status.HTTP_400_BAD_REQUEST)

            token_response = http_requests.post(
                "https://oauth2.googleapis.com/token",
                data={
                    "code": code,
                    "client_id": GOOGLE_CLIENT_ID,
                    "client_secret": GOOGLE_CLIENT_SECRET,
                    "redirect_uri": redirect_uri,
                    "grant_type": "authorization_code",
                },
                timeout=10,
            )

            if token_response.status_code != 200:
                logger.warning(
                    "Google token exchange failed: %s %s",
                    token_response.status_code, token_response.text[:500],
                )
                return Response(
                    {"error": "Google token exchange başarısız."},
                    status=status.HTTP_401_UNAUTHORIZED,
                )

            id_token_str = token_response.json().get("id_token")

        # id_token doğrulama (hem code flow hem eski flow için ortak)
        if not id_token_str:
            return Response({"error": "code veya id_token gerekli."}, status=status.HTTP_400_BAD_REQUEST)

        try:
            idinfo = google_id_token.verify_oauth2_token(
                id_token_str, google_requests.Request(), GOOGLE_CLIENT_ID
            )
        except ValueError:
            return Response({"error": "Geçersiz Google token."}, status=status.HTTP_401_UNAUTHORIZED)

        email = idinfo.get("email")
        first_name = idinfo.get("given_name", "")
        last_name = idinfo.get("family_name", "")

        if not email:
            return Response({"error": "Google hesabında email bulunamadı."}, status=status.HTTP_400_BAD_REQUEST)

        # Hesaplar e-postayla eşleştiği için doğrulanmamış bir Google e-postası
        # o adresin sahibinin PaceUp hesabına giriş demek olurdu.
        if not idinfo.get("email_verified"):
            return Response({"error": "Google e-posta adresi doğrulanmamış."}, status=status.HTTP_401_UNAUTHORIZED)

        return social_sign_in(email, first_name, last_name)


class AppleSignInView(APIView):
    """Sign in with Apple — App Store Guideline 4.8 gereği Google ile eşdeğer login.

    Frontend `expo-apple-authentication` ile native Apple Sign-In yapar ve
    `identity_token` (JWT) gönderir. Token Apple'ın public key'leriyle doğrulanır.

    Apple email/isim'i SADECE ilk girişte döner — sonraki girişlerde token'da
    email claim'i olur ama isim asla gelmez. O yüzden frontend ilk akıştan
    aldığı `full_name`'i body'de iletir; kullanıcı yoksa onu kaydederiz.
    Apple "Hide My Email" seçilirse email bir privaterelay.appleid.com adresi
    olur — bu tamamen geçerli, normal email gibi saklanır.
    """
    permission_classes = [permissions.AllowAny]
    throttle_scope = "auth"

    def post(self, request):
        identity_token = request.data.get("identity_token")
        if not identity_token:
            return Response(
                {"error": "identity_token gerekli."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            signing_key = _apple_jwk_client.get_signing_key_from_jwt(identity_token)
            claims = jwt.decode(
                identity_token,
                signing_key.key,
                algorithms=["RS256"],
                audience=APPLE_CLIENT_ID,
                issuer=APPLE_ISSUER,
            )
        except jwt.PyJWTError:
            return Response(
                {"error": "Geçersiz Apple token."},
                status=status.HTTP_401_UNAUTHORIZED,
            )

        # "sub" = Apple'ın değişmez kullanıcı kimliği. Email her zaman token'da
        # bulunmaz; bulunmuyorsa sub bazlı bir placeholder email kullanırız.
        apple_sub = claims.get("sub")
        email = claims.get("email")

        if not apple_sub:
            return Response(
                {"error": "Apple token'ında kullanıcı kimliği bulunamadı."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not email:
            email = f"{apple_sub}@privaterelay.appleid.com"

        full_name = request.data.get("full_name") or {}
        first_name = (full_name.get("givenName") or "").strip()
        last_name = (full_name.get("familyName") or "").strip()

        return social_sign_in(email, first_name, last_name)