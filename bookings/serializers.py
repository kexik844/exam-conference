from django.utils import timezone
from rest_framework import serializers

from .models import Booking, Room


class RoomSerializer(serializers.ModelSerializer):
    room_type_label = serializers.CharField(source="get_room_type_display", read_only=True)

    class Meta:
        model = Room
        fields = ("id", "name", "room_type", "room_type_label", "capacity", "is_active")


class RoomFilterSerializer(serializers.Serializer):
    room_type = serializers.ChoiceField(choices=Room.Type.choices, required=False)
    min_capacity = serializers.IntegerField(min_value=1, required=False)


class BookingSerializer(serializers.ModelSerializer):
    room = serializers.PrimaryKeyRelatedField(queryset=Room.objects.filter(is_active=True))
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
            "payment_method",
            "payment_method_label",
            "status",
            "status_label",
            "created_at",
        )
        read_only_fields = ("id", "user", "status", "created_at")

    def validate_start_at(self, value):
        if value <= timezone.now():
            raise serializers.ValidationError("Выберите дату и время в будущем.")
        return value
