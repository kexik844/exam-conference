from rest_framework import generics, mixins, permissions, viewsets

from .models import Booking, Room
from .serializers import (
    BookingSerializer,
    RegistrationSerializer,
    RoomFilterSerializer,
    RoomSerializer,
)


class RegistrationView(generics.CreateAPIView):
    permission_classes = [permissions.AllowAny]
    serializer_class = RegistrationSerializer


class RoomViewSet(viewsets.ReadOnlyModelViewSet):
    permission_classes = [permissions.AllowAny]
    queryset = Room.objects.filter(is_active=True)
    serializer_class = RoomSerializer

    def get_queryset(self):
        rooms = super().get_queryset()
        if self.action != "list":
            return rooms

        filters = RoomFilterSerializer(data=self.request.query_params)
        filters.is_valid(raise_exception=True)
        if "room_type" in filters.validated_data:
            rooms = rooms.filter(room_type=filters.validated_data["room_type"])
        if "min_capacity" in filters.validated_data:
            rooms = rooms.filter(capacity__gte=filters.validated_data["min_capacity"])
        return rooms


class BookingViewSet(
    mixins.CreateModelMixin,
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    viewsets.GenericViewSet,
):
    permission_classes = [permissions.IsAuthenticated]
    serializer_class = BookingSerializer

    def get_queryset(self):
        return Booking.objects.filter(user=self.request.user).select_related("room")

    def perform_create(self, serializer):
        serializer.save(user=self.request.user)
