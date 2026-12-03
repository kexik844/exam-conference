from datetime import timedelta

from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models


class Room(models.Model):
    class Type(models.TextChoices):
        CLASSROOM = "classroom", "Аудитория"
        COWORKING = "coworking", "Коворкинг"
        CINEMA = "cinema", "Кинозал"

    name = models.CharField("название", max_length=120)
    room_type = models.CharField("тип", max_length=16, choices=Type.choices)
    capacity = models.PositiveIntegerField(
        "вместимость", validators=[MinValueValidator(1)]
    )
    is_active = models.BooleanField("доступно для бронирования", default=True)

    class Meta:
        ordering = ["name", "pk"]
        verbose_name = "помещение"
        verbose_name_plural = "помещения"

    def __str__(self):
        return self.name


class BookingQuerySet(models.QuerySet):
    def overlapping(self, room_id, start_at, duration):
        return (
            self.filter(room_id=room_id, start_at__lt=start_at + duration)
            .exclude(status=Booking.Status.CANCELLED)
            .alias(end_at=models.F("start_at") + models.F("duration"))
            .filter(end_at__gt=start_at)
        )


class Booking(models.Model):
    class Payment(models.TextChoices):
        ON_SITE = "on_site", "На месте"
        SBP = "sbp", "СБП"

    class Status(models.TextChoices):
        NEW = "new", "Новая"
        SCHEDULED = "scheduled", "Мероприятие назначено"
        COMPLETED = "completed", "Завершено"
        CANCELLED = "cancelled", "Отменена"

    DEFAULT_DURATION = timedelta(hours=1)
    MAX_DURATION_MINUTES = 24 * 60
    objects = BookingQuerySet.as_manager()

    room = models.ForeignKey(
        Room, on_delete=models.PROTECT, related_name="bookings", verbose_name="помещение"
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="bookings",
        verbose_name="заявитель",
    )
    start_at = models.DateTimeField("начало мероприятия")
    duration = models.DurationField(
        "длительность",
        default=DEFAULT_DURATION,
        validators=[
            MinValueValidator(timedelta(minutes=1)),
            MaxValueValidator(timedelta(minutes=MAX_DURATION_MINUTES)),
        ],
    )
    payment_method = models.CharField("способ оплаты", max_length=16, choices=Payment.choices)
    status = models.CharField(
        "статус", max_length=16, choices=Status.choices, default=Status.NEW
    )
    created_at = models.DateTimeField("дата создания", auto_now_add=True)

    class Meta:
        ordering = ["-created_at", "-pk"]
        verbose_name = "заявка"
        verbose_name_plural = "заявки"
        indexes = [models.Index(fields=["room", "start_at"], name="booking_room_start_idx")]

    def clean(self):
        if not (self.room_id and self.start_at and self.duration):
            return
        if self.status == self.Status.CANCELLED:
            return
        try:
            conflicts = Booking.objects.overlapping(self.room_id, self.start_at, self.duration)
        except OverflowError as error:
            raise ValidationError("Дата окончания выходит за пределы допустимого диапазона.") from error
        if conflicts.exclude(pk=self.pk).exists():
            raise ValidationError("Помещение уже забронировано на это время.")

    def __str__(self):
        return f"Заявка №{self.pk} · {self.room}"


class Review(models.Model):
    booking = models.ForeignKey(
        Booking, on_delete=models.CASCADE, related_name="reviews", verbose_name="заявка"
    )
    author = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="reviews",
        verbose_name="автор",
    )
    rating = models.PositiveSmallIntegerField(
        "оценка", validators=[MinValueValidator(1), MaxValueValidator(5)]
    )
    text = models.TextField("текст")

    class Meta:
        verbose_name = "отзыв"
        verbose_name_plural = "отзывы"
        constraints = [
            models.CheckConstraint(
                condition=models.Q(rating__gte=1, rating__lte=5),
                name="review_rating_1_to_5",
            ),
        ]

    def clean(self):
        if not self.booking_id:
            return
        if self.author_id != self.booking.user_id:
            raise ValidationError("Отзыв может оставить только владелец заявки.")
        if self.booking.status != Booking.Status.COMPLETED:
            raise ValidationError("Отзыв доступен только по завершённой заявке.")
        if Review.objects.filter(booking=self.booking).exclude(pk=self.pk).exists():
            raise ValidationError("По этой заявке уже оставлен отзыв.")

    def __str__(self):
        return f"Отзыв №{self.pk} · {self.rating}/5"


class BookingStatusHistory(models.Model):
    booking = models.ForeignKey(Booking, on_delete=models.CASCADE, related_name="status_history")
    old_status = models.CharField(max_length=16, choices=Booking.Status.choices)
    new_status = models.CharField(max_length=16, choices=Booking.Status.choices)
    changed_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True)
    changed_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-changed_at", "-pk"]
        verbose_name = "история статуса"
        verbose_name_plural = "история статусов"
