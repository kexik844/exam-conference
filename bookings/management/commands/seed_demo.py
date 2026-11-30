from datetime import datetime, time, timedelta

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone

from bookings.models import Booking, Review, Room


DEMO_ROOMS = [
    ("Аудитория «Волга»", Room.Type.CLASSROOM, 24),
    ("Аудитория «Кама»", Room.Type.CLASSROOM, 36),
    ("Аудитория «Идель»", Room.Type.CLASSROOM, 60),
    ("Коворкинг «Точка»", Room.Type.COWORKING, 12),
    ("Коворкинг «Открытый стол»", Room.Type.COWORKING, 18),
    ("Коворкинг «Диалог»", Room.Type.COWORKING, 30),
    ("Кинозал «Кадр»", Room.Type.CINEMA, 48),
    ("Кинозал «Премьера»", Room.Type.CINEMA, 96),
]


class Command(BaseCommand):
    help = "Добавляет демонстрационные помещения, пользователей, заявки и отзыв."

    @transaction.atomic
    def handle(self, *args, **options):
        user_model = get_user_model()
        admin, created = user_model.objects.get_or_create(
            username="demo_admin",
            defaults={"is_staff": True, "is_superuser": True},
        )
        if created:
            admin.set_password("ConferenceAdmin!28")
            admin.save(update_fields=["password"])

        guests = []
        for username in ("demo_anna", "demo_ilya", "demo_maria"):
            user, created = user_model.objects.get_or_create(username=username)
            if created:
                user.set_password("ConferenceGuest!28")
                user.save(update_fields=["password"])
            guests.append(user)

        rooms = []
        for name, room_type, capacity in DEMO_ROOMS:
            room, _ = Room.objects.get_or_create(
                name=name, defaults={"room_type": room_type, "capacity": capacity}
            )
            rooms.append(room)

        first_day = timezone.localdate(admin.date_joined)
        first_slot = timezone.make_aware(datetime.combine(first_day, time(10)))
        payments = list(Booking.Payment.values)
        for index, day_offset in enumerate((-4, -3, -2, 1, 2, 3, 4, 5, 6, 7, 8, 9)):
            if day_offset < 0:
                status = Booking.Status.COMPLETED
            elif index < 7:
                status = Booking.Status.SCHEDULED
            else:
                status = Booking.Status.NEW

            user = guests[index % len(guests)]
            booking, _ = Booking.objects.get_or_create(
                user=user,
                room=rooms[index % len(rooms)],
                start_at=first_slot + timedelta(days=day_offset),
                defaults={"payment_method": payments[index % len(payments)], "status": status},
            )
            if index == 0 and booking.status == Booking.Status.COMPLETED:
                Review.objects.get_or_create(
                    booking=booking,
                    author=user,
                    defaults={"rating": 5, "text": "Удобная аудитория для презентаций."},
                )

        self.stdout.write(self.style.SUCCESS("Демонстрационные данные готовы."))
