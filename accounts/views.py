from django.conf import settings
from django.contrib.auth import authenticate
from django.http import JsonResponse
from django.middleware.csrf import get_token, rotate_token
from django.utils.decorators import method_decorator
from django.views.csrf import csrf_failure as default_csrf_failure
from django.views.decorators.cache import never_cache
from django.views.decorators.csrf import csrf_protect
from django.views.decorators.http import require_GET
from rest_framework import generics, permissions, status
from rest_framework.exceptions import AuthenticationFailed, NotFound
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView
from rest_framework_simplejwt.authentication import JWTAuthentication
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken

from .authentication import SessionJWTAuthentication, make_access_token
from .rate_limit import limit_failed_attempts
from .recovery import confirm_code, request_code
from .serializers import (
    AccountSerializer, LoginSerializer, RegistrationSerializer,
    ResetConfirmSerializer, ResetRequestSerializer,
)


REFRESH_COOKIE = "conference_refresh"
COOKIE_PATH = "/api/"


@require_GET
@never_cache
def csrf_token(request):
    return JsonResponse({"csrfToken": get_token(request)})


def csrf_failure(request, reason=""):
    if request.path.startswith("/api/"):
        return JsonResponse({"detail": "Обновите страницу и повторите запрос."}, status=403)
    return default_csrf_failure(request, reason=reason)


class RegistrationView(generics.CreateAPIView):
    authentication_classes = []
    permission_classes = [permissions.AllowAny]
    serializer_class = RegistrationSerializer
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "register"

    @limit_failed_attempts
    def create(self, request, *args, **kwargs):
        return super().create(request, *args, **kwargs)


@method_decorator(never_cache, name="dispatch")
class ProfileView(generics.RetrieveAPIView):
    authentication_classes = [SessionJWTAuthentication]
    serializer_class = AccountSerializer

    def get_object(self):
        return self.request.user


@method_decorator(never_cache, name="dispatch")
@method_decorator(csrf_protect, name="dispatch")
class CookieSessionView(APIView):
    authentication_classes = []
    permission_classes = [permissions.AllowAny]


class LoginView(CookieSessionView):
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "login"

    @limit_failed_attempts
    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = authenticate(request, **serializer.validated_data)
        if user is None:
            return Response({"detail": "Неверный логин или пароль."}, status=status.HTTP_401_UNAUTHORIZED)

        refresh = RefreshToken.for_user(user)
        rotate_token(request)
        response = Response({
            "access": make_access_token(refresh),
            "user": AccountSerializer(user).data,
        })
        response.set_cookie(
            REFRESH_COOKIE, str(refresh), path=COOKIE_PATH, httponly=True,
            samesite="Lax", secure=not settings.DEBUG,
        )
        return response


class RefreshView(CookieSessionView):
    def post(self, request):
        try:
            refresh = RefreshToken(request.COOKIES[REFRESH_COOKIE])
            JWTAuthentication().get_user(refresh)
        except (AuthenticationFailed, TokenError, KeyError):
            return Response({"detail": "Сессия завершена. Войдите снова."}, status=status.HTTP_401_UNAUTHORIZED)
        return Response({"access": make_access_token(refresh)})


class LogoutView(CookieSessionView):
    def post(self, request):
        raw_refresh = request.COOKIES.get(REFRESH_COOKIE)
        if raw_refresh:
            try:
                RefreshToken(raw_refresh).blacklist()
            except TokenError:
                pass

        response = Response(status=status.HTTP_204_NO_CONTENT)
        response.delete_cookie(REFRESH_COOKIE, path=COOKIE_PATH, samesite="Lax")
        return response


class RecoveryView(APIView):
    authentication_classes = []
    permission_classes = [permissions.AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "recovery"

    def initial(self, request, *args, **kwargs):
        if not settings.DEBUG:
            raise NotFound()
        super().initial(request, *args, **kwargs)


class ResetRequestView(RecoveryView):
    def post(self, request):
        serializer = ResetRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        request_code(**serializer.validated_data)
        return Response({"detail": "Если данные совпали, код появился в консоли Django."})


class ResetConfirmView(RecoveryView):
    def post(self, request):
        serializer = ResetConfirmSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        confirm_code(**serializer.validated_data)
        return Response(status=status.HTTP_204_NO_CONTENT)
