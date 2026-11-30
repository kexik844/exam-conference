from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.utils import timezone
from rest_framework import serializers

from .models import Booking, Room


User = get_user_model()


class RegistrationSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, trim_whitespace=False)

    class Meta:
        model = User
        fields = ("id", "username", "password")

    def validate(self, attrs):
        try:
            validate_password(attrs["password"], user=User(username=attrs["username"]))
        except DjangoValidationError as error:
            raise serializers.ValidationError({"password": error.messages}) from error
        return attrs

    def create(self, validated_data):
        return User.objects.create_user(**validated_data)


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
