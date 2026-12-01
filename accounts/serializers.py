from unicodedata import name

from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import IntegrityError, transaction
from rest_framework import serializers

from .models import Profile


User = get_user_model()


class AccountSerializer(serializers.ModelSerializer):
    full_name = serializers.CharField(source="profile.full_name", default="")
    phone = serializers.CharField(source="profile.phone", default="")
    role = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = ("id", "username", "full_name", "phone", "email", "role")

    def get_role(self, user):
        return "admin" if user.is_staff else "visitor"


class RegistrationSerializer(serializers.Serializer):
    username = serializers.RegexField(
        r"\A[A-Za-z0-9]+\Z",
        min_length=6,
        max_length=150,
        error_messages={
            "invalid": "Используйте только латинские буквы и цифры.",
            "min_length": "Логин должен содержать не менее 6 символов.",
            "blank": "Введите логин.",
            "required": "Введите логин.",
        },
    )
    password = serializers.CharField(
        write_only=True,
        trim_whitespace=False,
        min_length=8,
        max_length=128,
        error_messages={
            "min_length": "Пароль должен содержать не менее 8 символов.",
            "blank": "Введите пароль.",
            "required": "Введите пароль.",
        },
    )
    full_name = serializers.CharField(
        max_length=150, error_messages={"blank": "Введите ФИО.", "required": "Введите ФИО."}
    )
    phone = serializers.RegexField(
        r"\A8\([0-9]{3}\)[0-9]{3}-[0-9]{2}-[0-9]{2}\Z",
        error_messages={
            "invalid": "Введите телефон в формате 8(XXX)XXX-XX-XX.",
            "blank": "Введите телефон.",
            "required": "Введите телефон.",
        },
    )
    email = serializers.EmailField(
        max_length=254,
        error_messages={
            "invalid": "Введите корректный адрес электронной почты.",
            "blank": "Введите электронную почту.",
            "required": "Введите электронную почту.",
        },
    )

    def validate_username(self, value):
        if User.objects.filter(username=value).exists():
            raise serializers.ValidationError("Этот логин уже занят.")
        return value

    def validate_full_name(self, value):
        if any(
            char != " " and (not char.isalpha() or "CYRILLIC" not in name(char, ""))
            for char in value
        ):
            raise serializers.ValidationError("ФИО может содержать только кириллицу и пробелы.")
        return " ".join(value.split())

    def validate(self, attrs):
        candidate = User(username=attrs["username"], email=attrs["email"])
        try:
            validate_password(attrs["password"], user=candidate)
        except DjangoValidationError as error:
            raise serializers.ValidationError({"password": error.messages}) from error
        return attrs

    def create(self, validated_data):
        username = validated_data["username"]
        try:
            with transaction.atomic():
                user = User.objects.create_user(
                    username=username,
                    email=validated_data["email"],
                    password=validated_data["password"],
                )
                Profile.objects.create(
                    user=user, full_name=validated_data["full_name"], phone=validated_data["phone"]
                )
        except IntegrityError:
            if User.objects.filter(username=username).exists():
                raise serializers.ValidationError({"username": ["Этот логин уже занят."]})
            raise
        return user

    def to_representation(self, instance):
        return AccountSerializer(instance).data


class LoginSerializer(serializers.Serializer):
    username = serializers.CharField(
        max_length=150, error_messages={"blank": "Введите логин.", "required": "Введите логин."}
    )
    password = serializers.CharField(
        trim_whitespace=False,
        max_length=128,
        write_only=True,
        error_messages={"blank": "Введите пароль.", "required": "Введите пароль."},
    )


class ResetRequestSerializer(serializers.Serializer):
    username = serializers.CharField(max_length=150)
    email = serializers.EmailField(max_length=254)


class ResetConfirmSerializer(ResetRequestSerializer):
    code = serializers.RegexField(
        r"\A[0-9]{6}\Z", error_messages={"invalid": "Введите шестизначный код."}
    )
    password = serializers.CharField(
        write_only=True,
        trim_whitespace=False,
        min_length=8,
        max_length=128,
        error_messages={"min_length": "Пароль должен содержать не менее 8 символов."},
    )
