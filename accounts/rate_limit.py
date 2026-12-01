from datetime import timedelta
from functools import wraps
from math import ceil

from django.core.cache import cache
from django.db.models import Case, F, Value, When
from django.utils import timezone
from django.utils.crypto import salted_hmac
from rest_framework import status
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response

from .models import AuthAttempt


MAX_FAILURES = 5
FAILURE_WINDOW = timedelta(minutes=5)
COOLDOWN = timedelta(minutes=1)


class FailedAttempts:
    def __init__(self, scope, request):
        address = request.META.get("REMOTE_ADDR", "")
        self.key = salted_hmac("accounts.failed_attempts", f"{scope}:{address}", algorithm="sha256").hexdigest()
        self.attempts = AuthAttempt.objects.filter(pk=self.key)

    def remaining_seconds(self):
        now = timezone.now()
        expires_at = self.attempts.filter(
            failed_attempts__gte=MAX_FAILURES, expires_at__gt=now
        ).values_list("expires_at", flat=True).first()
        return ceil((expires_at - now).total_seconds()) if expires_at else 0

    def record_failure(self):
        now = timezone.now()
        if cache.add("accounts:prune-auth-attempts", True, timeout=3600):
            AuthAttempt.objects.filter(expires_at__lte=now).delete()

        self.attempts.get_or_create(
            pk=self.key, defaults={"expires_at": now + FAILURE_WINDOW}
        )
        self.attempts.filter(expires_at__lte=now).update(
            failed_attempts=0, expires_at=now + FAILURE_WINDOW
        )
        self.attempts.filter(failed_attempts__lt=MAX_FAILURES, expires_at__gt=now).update(
            failed_attempts=F("failed_attempts") + 1,
            expires_at=Case(
                When(failed_attempts=MAX_FAILURES - 1, then=Value(now + COOLDOWN)),
                default=F("expires_at"),
            ),
        )
        return self.remaining_seconds()

    def record_success(self):
        self.attempts.filter(failed_attempts__lt=MAX_FAILURES).delete()


def cooldown_response(seconds):
    return Response(
        {"detail": "Слишком много неудачных попыток. Попробуйте позже.", "retry_after": seconds},
        status=status.HTTP_429_TOO_MANY_REQUESTS,
        headers={"Retry-After": str(seconds)},
    )


def limit_failed_attempts(handler):
    @wraps(handler)
    def wrapped(view, request, *args, **kwargs):
        attempts = FailedAttempts(view.throttle_scope, request)
        wait = attempts.remaining_seconds()
        if wait:
            return cooldown_response(wait)

        try:
            response = handler(view, request, *args, **kwargs)
        except ValidationError:
            wait = attempts.record_failure()
            if wait:
                return cooldown_response(wait)
            raise

        if response.status_code == status.HTTP_401_UNAUTHORIZED:
            wait = attempts.record_failure()
            if wait:
                return cooldown_response(wait)
        elif status.is_success(response.status_code):
            attempts.record_success()
        return response

    return wrapped
