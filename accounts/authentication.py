from rest_framework_simplejwt.authentication import JWTAuthentication
from rest_framework_simplejwt.exceptions import AuthenticationFailed
from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken


def make_access_token(refresh):
    access = refresh.access_token
    access["sid"] = refresh["jti"]
    return str(access)


class SessionJWTAuthentication(JWTAuthentication):
    def get_user(self, validated_token):
        session_id = validated_token.get("sid")
        if not session_id or BlacklistedToken.objects.filter(token__jti=session_id).exists():
            raise AuthenticationFailed("Сессия завершена. Войдите снова.")
        return super().get_user(validated_token)
