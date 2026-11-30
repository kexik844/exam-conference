from django.contrib import admin
from django.urls import include, path
from django.views.generic import RedirectView
from rest_framework.authtoken.views import obtain_auth_token
from rest_framework.permissions import AllowAny
from rest_framework.routers import APIRootView, DefaultRouter

from bookings.views import BookingViewSet, RegistrationView, RoomViewSet


class PublicAPIRootView(APIRootView):
    permission_classes = [AllowAny]


router = DefaultRouter()
router.APIRootView = PublicAPIRootView
router.register("rooms", RoomViewSet, basename="room")
router.register("bookings", BookingViewSet, basename="booking")

urlpatterns = [
    path("", RedirectView.as_view(url="/api/", permanent=False)),
    path("admin/", admin.site.urls),
    path("api/register/", RegistrationView.as_view(), name="register"),
    path("api/token/", obtain_auth_token, name="token"),
    path("api-auth/", include("rest_framework.urls")),
    path("api/", include(router.urls)),
]
