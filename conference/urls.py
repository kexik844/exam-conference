from django.contrib import admin
from django.urls import include, path, re_path
from rest_framework.permissions import AllowAny
from rest_framework.routers import APIRootView, DefaultRouter

from accounts.views import (
    LoginView,
    LogoutView,
    ProfileView,
    RefreshView,
    RegistrationView,
    ResetConfirmView,
    ResetRequestView,
    csrf_token,
)
from bookings.views import AdminBookingViewSet, BookingViewSet, RoomViewSet
from .frontend import frontend_asset, frontend_page


class PublicAPIRootView(APIRootView):
    permission_classes = [AllowAny]


router = DefaultRouter()
router.APIRootView = PublicAPIRootView
router.register("admin/bookings", AdminBookingViewSet, basename="admin-booking")
router.register("rooms", RoomViewSet, basename="room")
router.register("bookings", BookingViewSet, basename="booking")

urlpatterns = [
    re_path(r"^(?:(?:admin/bookings|register|login|profile(?:/bookings/[0-9]+)?|reset-password|rooms(?:/[0-9]+/book)?|bookings/[0-9]+)/?)?$", frontend_page, name="frontend"),
    path("assets/<path:path>", frontend_asset),
    path("admin/", admin.site.urls),
    path("api/csrf/", csrf_token, name="csrf"),
    path("api/register/", RegistrationView.as_view(), name="register"),
    path("api/login/", LoginView.as_view(), name="login"),
    path("api/token/", LoginView.as_view(), name="token"),
    path("api/token/refresh/", RefreshView.as_view(), name="token-refresh"),
    path("api/me/", ProfileView.as_view(), name="me"),
    path("api/logout/", LogoutView.as_view(), name="logout"),
    path("api/password-reset/request/", ResetRequestView.as_view(), name="reset-request"),
    path("api/password-reset/confirm/", ResetConfirmView.as_view(), name="reset-confirm"),
    path("api-auth/", include("rest_framework.urls")),
    path("api/", include(router.urls)),
]
