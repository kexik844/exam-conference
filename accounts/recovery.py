from datetime import timedelta
from logging import getLogger
from secrets import randbelow

from django.contrib.auth import get_user_model
from django.contrib.auth.hashers import check_password, make_password
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from django.utils import timezone
from rest_framework import serializers

from .models import PasswordResetCode


logger = getLogger("accounts")
User = get_user_model()
CODE_LIFETIME = timedelta(minutes=10)
RESEND_PERIOD = timedelta(minutes=1)
MAX_ATTEMPTS = 5


def request_code(username, email):
    with transaction.atomic():
        user = User.objects.select_for_update().filter(
            username=username, email__iexact=email, is_active=True
        ).first()
        if user is None:
            return

        now = timezone.now()
        current = getattr(user, "passwordresetcode", None)
        if current and current.expires_at - now > CODE_LIFETIME - RESEND_PERIOD:
            return

        code = f"{randbelow(1_000_000):06d}"
        PasswordResetCode.objects.update_or_create(
            user=user,
            defaults={"digest": make_password(code), "expires_at": now + CODE_LIFETIME, "attempts": 0},
        )
        transaction.on_commit(lambda: logger.info("Учебный код для %s: %s", username, code))


def confirm_code(username, email, code, password):
    with transaction.atomic():
        user = User.objects.select_for_update().filter(
            username=username, email__iexact=email, is_active=True
        ).first()
        record = getattr(user, "passwordresetcode", None)
        if record and record.expires_at > timezone.now() and record.attempts < MAX_ATTEMPTS:
            if check_password(code, record.digest):
                try:
                    validate_password(password, user=user)
                except DjangoValidationError as error:
                    raise serializers.ValidationError({"password": error.messages}) from error
                user.set_password(password)
                user.save(update_fields=["password"])
                record.delete()
                return
            record.attempts += 1
            record.save(update_fields=["attempts"])

    raise serializers.ValidationError({"code": ["Код неверный, просрочен или уже использован."]})
