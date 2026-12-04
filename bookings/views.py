from django.db import transaction
from django.db.models import Prefetch, Count
from django.utils import timezone
from rest_framework import mixins, permissions, serializers, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import APIException
from rest_framework.response import Response

from accounts.authentication import SessionJWTAuthentication

from .models import Booking, BookingStatusHistory, Review, Room
from .serializers import (
    AdminBookingSerializer, AdminBookingFilterSerializer, StatusChangeSerializer, BulkStatusSerializer,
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

    @action(detail=False, methods=["get"], url_path="options", url_name="options")
    def options_list(self, request):
        return Response({
            "room_types": [{"value": value, "label": label} for value, label in Room.Type.choices],
        })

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
        previous = booking.status
        booking.status = Booking.Status.CANCELLED
        booking.save(update_fields=["status"])
        BookingStatusHistory.objects.create(booking=booking, old_status=previous, new_status=booking.status, changed_by=request.user)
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


class AdminBookingViewSet(viewsets.ReadOnlyModelViewSet):
    authentication_classes = [SessionJWTAuthentication]
    permission_classes = [permissions.IsAdminUser]
    serializer_class = AdminBookingSerializer
    queryset = Booking.objects.select_related("room", "user", "user__profile")

    def get_queryset(self):
        queryset = super().get_queryset()
        filters = AdminBookingFilterSerializer(data=self.request.query_params)
        filters.is_valid(raise_exception=True)
        values = filters.validated_data
        if values.get("status"):
            queryset = queryset.filter(status=values["status"])
        if values.get("date"):
            queryset = queryset.filter(start_at__date=values["date"])
        if values.get("search"):
            queryset = queryset.filter(user__username__icontains=values["search"])
        return queryset

    @action(detail=False, methods=["get"])
    def counts(self, request):
        rows = self.get_queryset().order_by().values("status").annotate(total=Count("id"))
        counts = {value: 0 for value, label in Booking.Status.choices}
        counts.update({row["status"]: row["total"] for row in rows})
        return Response(counts)

    @staticmethod
    def change_one(pk, new_status, user):
        with transaction.atomic():
            booking = Booking.objects.select_for_update().select_related("room", "user", "user__profile").filter(pk=pk).first()
            if booking is None:
                return None, "Заявка не найдена."
            allowed = {Booking.Status.NEW: Booking.Status.SCHEDULED, Booking.Status.SCHEDULED: Booking.Status.COMPLETED}
            if allowed.get(booking.status) != new_status:
                return None, f"Недопустимый переход: «{booking.get_status_display()}» → «{dict(Booking.Status.choices).get(new_status, new_status)}»."
            previous = booking.status
            booking.status = new_status
            booking.save(update_fields=["status"])
            BookingStatusHistory.objects.create(booking=booking, old_status=previous, new_status=new_status, changed_by=user)
            return booking, None

    @action(detail=True, methods=["patch"], url_path="status")
    def change_status(self, request, pk=None):
        data = StatusChangeSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        booking, error = self.change_one(pk, data.validated_data["status"], request.user)
        if error:
            return Response({"detail": error}, status=400 if Booking.objects.filter(pk=pk).exists() else 404)
        return Response(self.get_serializer(booking).data)

    @action(detail=False, methods=["post"], url_path="bulk-status")
    def bulk_status(self, request):
        data = BulkStatusSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        successes, errors = [], []
        for pk in data.validated_data["ids"]:
            booking, error = self.change_one(pk, data.validated_data["status"], request.user)
            if error:
                errors.append({"id": pk, "detail": error})
            else:
                successes.append(self.get_serializer(booking).data)
        return Response({"updated": successes, "errors": errors})

    @action(detail=True, methods=["get"])
    def history(self, request, pk=None):
        booking = self.get_object()
        return Response([{"old_status": item.old_status, "new_status": item.new_status, "changed_by": item.changed_by.username if item.changed_by else None, "changed_at": item.changed_at} for item in booking.status_history.select_related("changed_by")])
