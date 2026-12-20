"""Kullanıcı başına token iptali.

SimpleJWT'nin blacklist'i kapalı (ADR 0004) ve CHECK_REVOKE_TOKEN eski
token'larda claim olmadığı için tüm kullanıcıları çıkarırdı. Bunun yerine
User.tokens_valid_after: bu andan önce üretilmiş (iat) access ve refresh
token'lar reddedilir. Alan boşsa kısıt yok — mevcut oturumlar etkilenmez.
"""
from django.contrib.auth import get_user_model
from rest_framework_simplejwt.authentication import JWTAuthentication
from rest_framework_simplejwt.exceptions import AuthenticationFailed, InvalidToken
from rest_framework_simplejwt.serializers import TokenRefreshSerializer
from rest_framework_simplejwt.settings import api_settings


def token_is_revoked(user, token) -> bool:
    cutoff = getattr(user, "tokens_valid_after", None)
    if cutoff is None:
        return False
    iat = token.get("iat")
    return iat is None or int(iat) < int(cutoff.timestamp())


class RevocableJWTAuthentication(JWTAuthentication):
    def get_user(self, validated_token):
        user = super().get_user(validated_token)
        if token_is_revoked(user, validated_token):
            raise AuthenticationFailed("Token has been revoked", code="token_revoked")
        return user


class RevocableTokenRefreshSerializer(TokenRefreshSerializer):
    def validate(self, attrs):
        refresh = self.token_class(attrs["refresh"])
        user_id = refresh.get(api_settings.USER_ID_CLAIM)
        user = get_user_model().objects.filter(
            **{api_settings.USER_ID_FIELD: user_id}
        ).only("id", "tokens_valid_after").first()
        if user is None or token_is_revoked(user, refresh):
            raise InvalidToken("Token has been revoked")
        return super().validate(attrs)
