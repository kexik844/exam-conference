from django.db import transaction
from django.db.models import Prefetch
from django.utils import timezone
from rest_framework import mixins, permissions, serializers, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import APIException
from rest_framework.response import Response

from accounts.authentication import SessionJWTAuthentication

from .models import Booking, Review, Room
from .serializers import (
    BookingFilterSerializer,
    BookingSerializer,
    ReviewSerializer,
    RoomFilterSerializer,
    RoomSerializer,
)


class Conflict(APIException):
    status_code = status.HTTP_409_CONFLICT
    default_code = "conflict"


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
    authentication_classes = [SessionJWTAuthentication]
    permission_classes = [permissions.IsAuthenticated]
    serializer_class = BookingSerializer

    def get_queryset(self):
        user = self.request.user
        bookings = Booking.objects.filter(user=user).select_related("room", "user")
        bookings = bookings.prefetch_related(
            Prefetch(
                "reviews",
                queryset=Review.objects.filter(author=user).order_by("pk"),
                to_attr="owner_reviews",
            )
        )
        if self.action in ("cancel", "review"):
            return bookings.select_for_update(of=("self",))
        if self.action != "list":
            return bookings

        filters = BookingFilterSerializer(data=self.request.query_params)
        filters.is_valid(raise_exception=True)
        values = filters.validated_data
        if "status" in values:
            bookings = bookings.filter(status=values["status"])
        ordering = values["ordering"]
        return bookings.order_by(ordering, "-pk" if ordering.startswith("-") else "pk")

    @transaction.atomic
    def perform_create(self, serializer):
        data = serializer.validated_data
        room = Room.objects.select_for_update().filter(pk=data["room"].pk, is_active=True).first()
        if room is None:
            raise serializers.ValidationError({"room": ["Выберите доступное помещение."]})
        if data["start_at"] <= timezone.now():
            raise serializers.ValidationError({"start_at": ["Выберите дату и время в будущем."]})
        if Booking.objects.overlapping(room.pk, data["start_at"], data["duration"]).exists():
            raise Conflict("Помещение уже забронировано на это время. Выберите другое время или помещение.")

        booking = serializer.save(room=room, user=self.request.user, status=Booking.Status.NEW)
        booking.owner_reviews = []

    @action(detail=False, methods=["get"], url_path="options", url_name="options")
    def options_list(self, request):
        return Response({
            "payment_methods": [
                {"value": value, "label": label} for value, label in Booking.Payment.choices
            ],
            "statuses": [
                {"value": value, "label": label} for value, label in Booking.Status.choices
            ],
            "default_duration_minutes": int(Booking.DEFAULT_DURATION.total_seconds() / 60),
            "max_duration_minutes": Booking.MAX_DURATION_MINUTES,
        })

    @action(detail=True, methods=["post"])
    @transaction.atomic
    def cancel(self, request, pk=None):
        booking = self.get_object()
        if booking.status != Booking.Status.NEW:
            raise Conflict("Отменить можно только новую заявку.")
        booking.status = Booking.Status.CANCELLED
        booking.save(update_fields=["status"])
        return Response(self.get_serializer(booking).data)

    @action(detail=True, methods=["post"], serializer_class=ReviewSerializer)
    @transaction.atomic
    def review(self, request, pk=None):
        booking = self.get_object()
        if booking.status != Booking.Status.COMPLETED:
            raise Conflict("Отзыв доступен только по завершённой заявке.")
        if Review.objects.filter(booking=booking).exists():
            raise Conflict("По этой заявке уже оставлен отзыв.")

        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.save(booking=booking, author=request.user)
        return Response(serializer.data, status=status.HTTP_201_CREATED)
