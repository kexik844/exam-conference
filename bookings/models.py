from django.conf import settings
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


class Booking(models.Model):
    class Payment(models.TextChoices):
        ON_SITE = "on_site", "На месте"
        SBP = "sbp", "СБП"

    class Status(models.TextChoices):
        NEW = "new", "Новая"
        SCHEDULED = "scheduled", "Мероприятие назначено"
        COMPLETED = "completed", "Завершено"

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
    payment_method = models.CharField("способ оплаты", max_length=16, choices=Payment.choices)
    status = models.CharField(
        "статус", max_length=16, choices=Status.choices, default=Status.NEW
    )
    created_at = models.DateTimeField("дата создания", auto_now_add=True)

    class Meta:
        ordering = ["-created_at", "-pk"]
        verbose_name = "заявка"
        verbose_name_plural = "заявки"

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

    def __str__(self):
        return f"Отзыв №{self.pk} · {self.rating}/5"
