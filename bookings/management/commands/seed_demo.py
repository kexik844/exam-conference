from datetime import datetime, time, timedelta

from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group
from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone

from accounts.apps import ADMIN_GROUP
from accounts.models import Profile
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

        if admin.is_staff:
            admin.groups.add(Group.objects.get(name=ADMIN_GROUP))
        self.fill_profile(admin, "Администратор портала", "8(900)123-45-00")

        guests = []
        for username, full_name, phone in (
            ("demo_anna", "Соколова Анна Олеговна", "8(900)123-45-01"),
            ("demo_ilya", "Петров Илья Романович", "8(900)123-45-02"),
            ("demo_maria", "Иванова Мария Игоревна", "8(900)123-45-03"),
        ):
            user, created = user_model.objects.get_or_create(username=username)
            if created:
                user.set_password("ConferenceGuest!28")
                user.save(update_fields=["password"])
            self.fill_profile(user, full_name, phone)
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
        for index, day_offset in enumerate((-4, -3, -2, 1, 2, 3, 4, 5, 6, 7, 8, 9, -1, 10, 11, 12)):
            if day_offset < 0:
                status = Booking.Status.COMPLETED
            elif index == 15:
                status = Booking.Status.CANCELLED
            elif index < 7:
                status = Booking.Status.SCHEDULED
            else:
                status = Booking.Status.NEW

            user = guests[index % len(guests)] if index < 12 else guests[0]
            room = rooms[index % len(rooms)]
            start_at = first_slot + timedelta(days=day_offset)
            booking = Booking.objects.filter(user=user, room=room, start_at=start_at).first()
            if booking is None:
                if Booking.objects.overlapping(room.pk, start_at, Booking.DEFAULT_DURATION).exists():
                    continue
                booking = Booking.objects.create(
                    user=user, room=room, start_at=start_at,
                    payment_method=payments[index % len(payments)], status=status,
                )
            if (
                index == 0
                and booking.status == Booking.Status.COMPLETED
                and not booking.reviews.exists()
            ):
                Review.objects.create(
                    booking=booking, author=user, rating=5,
                    text="Удобная аудитория для презентаций.",
                )

        self.stdout.write(self.style.SUCCESS("Демонстрационные данные готовы."))

    def fill_profile(self, user, full_name, phone):
        if not user.email:
            user.email = f"{user.username}@example.test"
            user.save(update_fields=["email"])
        Profile.objects.get_or_create(user=user, defaults={"full_name": full_name, "phone": phone})
