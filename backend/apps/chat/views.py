import hashlib
import hmac
import logging
from datetime import timedelta

from django.conf import settings
from django.db import transaction
from django.db.models import Count
from django.utils import timezone
from rest_framework import mixins, permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response

from apps.chat.models import ChatMessage, Conversation
from apps.chat.serializers import ConversationDetailSerializer, ConversationSerializer
from apps.programs.models import Program

logger = logging.getLogger(__name__)

MAX_TEXT = 20000
MAX_MESSAGES_PER_RECORD = 20


def internal_chat_signature() -> str:
    """chatapi ile paylaşılan imza (DJANGO_SECRET_KEY'den türetilir, kota kaydındaki gibi)."""
    return hmac.new(
        settings.SECRET_KEY.encode(), b"paceup-internal-chat-history", hashlib.sha256
    ).hexdigest()


class ConversationPagination(PageNumberPagination):
    """Kenar çubuğu sohbetleri sayfa sayfa yükler (en yeni önce)."""

    page_size = 30
    page_size_query_param = "page_size"
    max_page_size = 100


class ConversationViewSet(
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.DestroyModelMixin,
    viewsets.GenericViewSet,
):
    """Kullanıcının Pacer sohbet geçmişi: listele, oku, sil. Yazma yalnızca chatapi'den."""

    permission_classes = [permissions.IsAuthenticated]
    pagination_class = ConversationPagination

    def get_queryset(self):
        qs = (
            Conversation.objects.filter(user=self.request.user)
            .annotate(message_count=Count("messages"))
            .order_by("-last_message_at")
        )
        # chatapi süresi dolmuş bir sohbete devam edilirken geçmişi thread_id ile bulur
        thread_id = self.request.query_params.get("thread_id")
        if thread_id:
            qs = qs.filter(thread_id=thread_id)
        return qs

    def get_serializer_class(self):
        return ConversationDetailSerializer if self.action == "retrieve" else ConversationSerializer

    @action(detail=False, methods=["post"], url_path="record")
    def record(self, request):
        """chatapi bir turu bitirince yazar. Gövde:
        {"thread_id", "language"?, "plan_created"?: bool,
         "messages": [{"role": "user"|"coach"|"answer", "text": "..."}]}"""
        signature = request.headers.get("X-PaceUp-Internal", "")
        if not hmac.compare_digest(signature, internal_chat_signature()):
            return Response(status=status.HTTP_403_FORBIDDEN)

        thread_id = str(request.data.get("thread_id") or "")[:100]
        messages = request.data.get("messages") or []
        if not thread_id or not isinstance(messages, list):
            return Response({"error": "thread_id ve messages gerekli"}, status=400)
        roles = {r.value for r in ChatMessage.Role}
        clean = [
            (m.get("role"), str(m.get("text") or "").strip()[:MAX_TEXT])
            for m in messages[:MAX_MESSAGES_PER_RECORD]
            if isinstance(m, dict) and m.get("role") in roles
        ]
        clean = [(r, t) for r, t in clean if t]
        if not clean:
            return Response({"status": "nothing"}, status=200)

        with transaction.atomic():
            conv, created = Conversation.objects.select_for_update().get_or_create(
                user=request.user,
                thread_id=thread_id,
                defaults={"language": str(request.data.get("language") or "")[:8]},
            )
            if not conv.title:
                first_user = next((t for r, t in clean if r == "user"), "")
                if first_user:
                    conv.title = first_user[:117] + ("…" if len(first_user) > 117 else "")
            if request.data.get("plan_created"):
                # Yalnızca bu turda gerçekten kurulan plan (araç başarısız olduysa eski
                # aktif plan bağlanmasın)
                active = Program.objects.filter(
                    user=request.user,
                    status="active",
                    created_at__gte=timezone.now() - timedelta(minutes=15),
                ).first()
                if active:
                    conv.program = active
            conv.last_message_at = timezone.now()
            conv.save()
            ChatMessage.objects.bulk_create(
                [ChatMessage(conversation=conv, role=r, text=t) for r, t in clean]
            )
        return Response({"status": "ok", "conversation_id": str(conv.id)}, status=201 if created else 200)
