from datetime import timedelta

from rest_framework import serializers

from .models import Booking, Review, Room


class RoomSerializer(serializers.ModelSerializer):
    room_type_label = serializers.CharField(source="get_room_type_display", read_only=True)

    class Meta:
        model = Room
        fields = ("id", "name", "room_type", "room_type_label", "capacity", "is_active")


class RoomFilterSerializer(serializers.Serializer):
    room_type = serializers.ChoiceField(choices=Room.Type.choices, required=False)
    min_capacity = serializers.IntegerField(min_value=1, required=False)


class BookingFilterSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=Booking.Status.choices, required=False)
    ordering = serializers.ChoiceField(
        choices=("start_at", "-start_at", "created_at", "-created_at"),
        default="-created_at",
    )


class ReviewSerializer(serializers.ModelSerializer):
    rating = serializers.IntegerField(min_value=1, max_value=5)
    text = serializers.CharField(max_length=2000)

    class Meta:
        model = Review
        fields = ("id", "rating", "text")


class DurationMinutesField(serializers.IntegerField):
    def run_validation(self, data=serializers.empty):
        return timedelta(minutes=super().run_validation(data))

    def to_representation(self, value):
        return int(value.total_seconds() / 60)


class BookingSerializer(serializers.ModelSerializer):
    room = serializers.PrimaryKeyRelatedField(queryset=Room.objects.filter(is_active=True))
    duration_minutes = DurationMinutesField(
        source="duration", min_value=1, max_value=Booking.MAX_DURATION_MINUTES,
        default=int(Booking.DEFAULT_DURATION.total_seconds() / 60),
    )
    review = serializers.SerializerMethodField()
    room_name = serializers.CharField(source="room.name", read_only=True)
    status_label = serializers.CharField(source="get_status_display", read_only=True)
    payment_method_label = serializers.CharField(
        source="get_payment_method_display", read_only=True
    )

    class Meta:
        model = Booking
        fields = (
            "id",
            "room",
            "room_name",
            "user",
            "start_at",
            "duration_minutes",
            "payment_method",
            "payment_method_label",
            "status",
            "status_label",
            "created_at",
            "review",
        )
        read_only_fields = ("id", "user", "status", "created_at")

    def validate(self, attrs):
        try:
            attrs["start_at"] + attrs["duration"]
        except OverflowError as error:
            raise serializers.ValidationError(
                {"start_at": "Дата окончания выходит за пределы допустимого диапазона."}
            ) from error
        return attrs

    def get_review(self, booking):
        reviews = booking.owner_reviews
        return ReviewSerializer(reviews[0]).data if reviews else None


class AdminBookingSerializer(serializers.ModelSerializer):
    room_name = serializers.CharField(source="room.name", read_only=True)
    room_type = serializers.CharField(source="room.get_room_type_display", read_only=True)
    room_capacity = serializers.IntegerField(source="room.capacity", read_only=True)
    username = serializers.CharField(source="user.username", read_only=True)
    full_name = serializers.SerializerMethodField()
    phone = serializers.SerializerMethodField()
    status_label = serializers.CharField(source="get_status_display", read_only=True)

    class Meta:
        model = Booking
        fields = ("id", "room_name", "room_type", "room_capacity", "username", "full_name", "phone", "start_at", "status", "status_label", "created_at")

    def get_full_name(self, obj):
        return getattr(getattr(obj.user, "profile", None), "full_name", "")

    def get_phone(self, obj):
        return getattr(getattr(obj.user, "profile", None), "phone", "")


class AdminBookingFilterSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=Booking.Status.choices, required=False)
    date = serializers.DateField(required=False)
    search = serializers.CharField(required=False, allow_blank=True, max_length=150)


class StatusChangeSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=Booking.Status.choices)


class BulkStatusSerializer(StatusChangeSerializer):
    ids = serializers.ListField(child=serializers.IntegerField(min_value=1), min_length=1, max_length=100, allow_empty=False)

    def validate_ids(self, value):
        if len(set(value)) != len(value):
            raise serializers.ValidationError("Номера заявок не должны повторяться.")
        return value
