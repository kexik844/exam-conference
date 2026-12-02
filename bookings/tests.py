from datetime import timedelta

from django.contrib.auth import get_user_model
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from .models import Booking, Review, Room


class ConferenceAPITests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.password = "SampleConference!12"
        cls.user = user_model.objects.create_user("anna", password=cls.password)
        cls.other = user_model.objects.create_user("ilya")
        cls.room = Room.objects.create(name="Аудитория", room_type="classroom", capacity=25)
        cls.large = Room.objects.create(name="Кинозал", room_type="cinema", capacity=80)
        cls.inactive = Room.objects.create(
            name="На ремонте", room_type="cinema", capacity=90, is_active=False
        )
        cls.future = timezone.now() + timedelta(days=2)
        for user, room in ((cls.user, cls.room), (cls.other, cls.large)):
            Booking.objects.create(
                user=user, room=room, start_at=cls.future, payment_method="sbp"
            )

    def setUp(self):
        self.rooms_url = reverse("room-list")
        self.bookings_url = reverse("booking-list")
        self.payload = {
            "room": self.room.pk,
            "start_at": (self.future + timedelta(hours=2)).isoformat(),
            "payment_method": "on_site",
        }

    def test_api_index_is_public(self):
        response = self.client.get(reverse("api-root"))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn("rooms", response.data)
        self.assertIn("bookings", response.data)

    def test_rooms_are_public_and_paginated(self):
        for index in range(6):
            Room.objects.create(name=f"Зал {index}", room_type="classroom", capacity=20)

        first_page = self.client.get(self.rooms_url)
        second_page = self.client.get(self.rooms_url, {"page": 2})

        self.assertEqual(first_page.status_code, status.HTTP_200_OK)
        self.assertEqual(first_page.data["count"], 8)
        self.assertEqual(len(first_page.data["results"]), 6)
        self.assertEqual(len(second_page.data["results"]), 2)
        ids = [item["id"] for item in first_page.data["results"] + second_page.data["results"]]
        self.assertEqual(len(set(ids)), 8)
        self.assertNotIn(self.inactive.pk, ids)

    def test_room_detail_is_public_but_inactive_room_is_hidden(self):
        response = self.client.get(reverse("room-detail", args=[self.room.pk]))
        hidden = self.client.get(reverse("room-detail", args=[self.inactive.pk]))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["room_type_label"], "Аудитория")
        self.assertEqual(hidden.status_code, status.HTTP_404_NOT_FOUND)

    def test_room_filters_apply_together(self):
        response = self.client.get(self.rooms_url, {"room_type": "cinema", "min_capacity": 80})

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual([item["id"] for item in response.data["results"]], [self.large.pk])

    def test_room_filters_apply_individually(self):
        by_type = self.client.get(self.rooms_url, {"room_type": "classroom"})
        by_capacity = self.client.get(self.rooms_url, {"min_capacity": 79})

        self.assertEqual([item["id"] for item in by_type.data["results"]], [self.room.pk])
        self.assertEqual([item["id"] for item in by_capacity.data["results"]], [self.large.pk])

    def test_invalid_room_type_and_capacity_are_rejected(self):
        response = self.client.get(self.rooms_url, {"room_type": "office", "min_capacity": -1})

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("room_type", response.data)
        self.assertIn("min_capacity", response.data)

    def test_booking_list_and_create_require_authentication(self):
        lookup = self.client.get(self.bookings_url)
        create = self.client.post(self.bookings_url, self.payload, format="json")

        self.assertEqual(lookup.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(create.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_create_sets_owner_and_status_on_server(self):
        self.client.force_authenticate(self.user)
        payload = {**self.payload, "user": self.other.pk, "status": "completed"}
        response = self.client.post(self.bookings_url, payload, format="json")

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        booking = Booking.objects.get(pk=response.data["id"])
        self.assertEqual(booking.user, self.user)
        self.assertEqual(booking.status, Booking.Status.NEW)
        self.assertEqual(response.data["status_label"], "Новая")
        self.assertEqual(response.data["duration_minutes"], 60)

    def test_booking_list_and_detail_are_limited_to_owner(self):
        self.client.force_authenticate(self.user)
        own_booking = Booking.objects.get(user=self.user)
        other_booking = Booking.objects.get(user=self.other)
        listing = self.client.get(self.bookings_url)
        own = self.client.get(reverse("booking-detail", args=[own_booking.pk]))
        other = self.client.get(reverse("booking-detail", args=[other_booking.pk]))

        self.assertEqual(listing.status_code, status.HTTP_200_OK)
        self.assertEqual([item["id"] for item in listing.data["results"]], [own_booking.pk])
        self.assertEqual(own.status_code, status.HTTP_200_OK)
        self.assertEqual(other.status_code, status.HTTP_404_NOT_FOUND)

    def test_booking_status_cannot_be_changed_through_user_api(self):
        self.client.force_authenticate(self.user)
        booking = Booking.objects.get(user=self.user)
        response = self.client.patch(
            reverse("booking-detail", args=[booking.pk]), {"status": "completed"}, format="json"
        )

        self.assertEqual(response.status_code, status.HTTP_405_METHOD_NOT_ALLOWED)
        booking.refresh_from_db()
        self.assertEqual(booking.status, Booking.Status.NEW)

    def test_past_booking_is_rejected(self):
        self.client.force_authenticate(self.user)
        past = timezone.now() - timedelta(days=1)
        response = self.client.post(
            self.bookings_url, {**self.payload, "start_at": past.isoformat()}, format="json"
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("start_at", response.data)

    def test_invalid_payment_is_rejected(self):
        self.client.force_authenticate(self.user)
        response = self.client.post(
            self.bookings_url, {**self.payload, "payment_method": "card"}, format="json"
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("payment_method", response.data)

    def test_missing_or_inactive_room_is_rejected(self):
        self.client.force_authenticate(self.user)
        for room_id in (self.inactive.pk, 999999):
            with self.subTest(room_id=room_id):
                response = self.client.post(
                    self.bookings_url, {**self.payload, "room": room_id}, format="json"
                )

                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                self.assertIn("room", response.data)

    def test_registration_and_login_allow_api_access(self):
        credentials = {"username": "newguest", "password": "GuestConference!52"}
        registration = self.client.post(
            reverse("register"),
            {
                **credentials,
                "full_name": "Иван Петров",
                "phone": "8(900)123-45-67",
                "email": "newguest@example.test",
            },
            format="json",
        )
        self.assertEqual(registration.status_code, status.HTTP_201_CREATED)
        self.assertNotIn("password", registration.data)

        login = self.client.post(reverse("token"), credentials, format="json")
        self.assertEqual(login.status_code, status.HTTP_200_OK)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {login.data['access']}")
        response = self.client.post(self.bookings_url, self.payload, format="json")

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["user"], registration.data["id"])

    def test_admin_status_update_is_visible_to_the_owner(self):
        admin = get_user_model().objects.create_superuser("dispatcher")
        booking = Booking.objects.get(user=self.user)
        self.client.force_login(admin)
        admin_url = reverse("admin:bookings_booking_change", args=[booking.pk])

        response = self.client.post(
            admin_url,
            {
                "room": self.room.pk,
                "user": self.user.pk,
                "start_at_0": "2027-12-10",
                "start_at_1": "14:30:00",
                "duration": "01:00:00",
                "payment_method": booking.payment_method,
                "status": Booking.Status.SCHEDULED,
                "_save": "1",
            },
        )
        self.assertEqual(response.status_code, status.HTTP_302_FOUND)

        self.client.logout()
        self.client.force_authenticate(self.user)
        response = self.client.get(reverse("booking-detail", args=[booking.pk]))

        self.assertEqual(response.data["status_label"], "Мероприятие назначено")

    def test_booking_options_equal_model_choices(self):
        self.client.force_authenticate(self.user)
        response = self.client.get(reverse("booking-options"))
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            [option["value"] for option in response.data["payment_methods"]],
            list(Booking.Payment.values),
        )

    def test_exact_slot_conflicts_even_for_another_user(self):
        self.client.force_authenticate(self.other)
        response = self.client.post(
            self.bookings_url, {**self.payload, "start_at": self.future.isoformat()}, format="json"
        )
        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)

    def test_partial_overlaps_on_both_sides_and_full_containment_are_rejected(self):
        self.client.force_authenticate(self.user)
        for offset, duration in ((-30, 45), (30, 60), (-30, 120), (10, 10)):
            with self.subTest(offset=offset, duration=duration):
                response = self.client.post(self.bookings_url, {
                    **self.payload,
                    "start_at": (self.future + timedelta(minutes=offset)).isoformat(),
                    "duration_minutes": duration,
                }, format="json")
                self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)

    def test_back_to_back_bookings_are_allowed(self):
        self.client.force_authenticate(self.user)
        for offset, duration in ((-30, 30), (60, 120)):
            with self.subTest(offset=offset, duration=duration):
                response = self.client.post(self.bookings_url, {
                    **self.payload,
                    "start_at": (self.future + timedelta(minutes=offset)).isoformat(),
                    "duration_minutes": duration,
                }, format="json")
                self.assertEqual(response.status_code, status.HTTP_201_CREATED)
                self.assertEqual(response.data["duration_minutes"], duration)

    def test_same_time_in_another_room_is_allowed(self):
        self.client.force_authenticate(self.user)
        room = Room.objects.create(name="Зал 2", room_type="cinema", capacity=8)
        response = self.client.post(self.bookings_url, {
            **self.payload, "room": room.pk, "start_at": self.future.isoformat(),
        }, format="json")
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)

    def test_invalid_duration_is_rejected(self):
        self.client.force_authenticate(self.user)
        for duration in (0, 1441, 1.5, 10**20):
            with self.subTest(duration=duration):
                response = self.client.post(
                    self.bookings_url, {**self.payload, "duration_minutes": duration}, format="json"
                )
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                self.assertIn("duration_minutes", response.data)

    def test_cancel_new_booking_and_reuse_slot(self):
        self.client.force_authenticate(self.user)
        booking = Booking.objects.get(user=self.user)
        url = reverse("booking-cancel", args=[booking.pk])
        response = self.client.post(url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["status"], Booking.Status.CANCELLED)
        self.assertEqual(self.client.post(url).status_code, status.HTTP_409_CONFLICT)

        replacement = self.client.post(
            self.bookings_url, {**self.payload, "start_at": self.future.isoformat()}, format="json"
        )
        self.assertEqual(replacement.status_code, status.HTTP_201_CREATED)

    def test_cannot_cancel_scheduled_completed_or_foreign_booking(self):
        self.client.force_authenticate(self.user)
        booking = Booking.objects.get(user=self.user)
        for booking_status in (Booking.Status.SCHEDULED, Booking.Status.COMPLETED):
            booking.status = booking_status
            booking.save(update_fields=["status"])
            response = self.client.post(reverse("booking-cancel", args=[booking.pk]))
            self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
            booking.refresh_from_db()
            self.assertEqual(booking.status, booking_status)

        foreign = Booking.objects.get(user=self.other)
        self.assertEqual(
            self.client.post(reverse("booking-cancel", args=[foreign.pk])).status_code,
            status.HTTP_404_NOT_FOUND,
        )

    def test_list_filters_and_sorts_only_own_bookings(self):
        self.client.force_authenticate(self.user)
        own = Booking.objects.get(user=self.user)
        older = Booking.objects.create(
            user=self.user, room=self.room, start_at=self.future - timedelta(days=1),
            payment_method="sbp",
        )
        Booking.objects.create(
            user=self.user, room=self.room, start_at=self.future + timedelta(days=1),
            payment_method="sbp", status=Booking.Status.SCHEDULED,
        )
        for ordering, expected in (("start_at", [older.pk, own.pk]), ("-start_at", [own.pk, older.pk])):
            with self.subTest(ordering=ordering):
                response = self.client.get(self.bookings_url, {"status": "new", "ordering": ordering})
                self.assertEqual(response.status_code, status.HTTP_200_OK)
                self.assertEqual([row["id"] for row in response.data["results"]], expected)

    def test_list_keeps_pagination_with_filter(self):
        self.client.force_authenticate(self.user)
        last_booking = None
        for offset in range(1, 7):
            last_booking = Booking.objects.create(
                user=self.user, room=self.room, start_at=self.future + timedelta(days=offset),
                payment_method="sbp",
            )
        response = self.client.get(self.bookings_url, {"status": "new", "ordering": "start_at", "page": 2})
        self.assertEqual(response.data["count"], 7)
        self.assertEqual([row["id"] for row in response.data["results"]], [last_booking.pk])

    def test_list_rejects_unknown_status_and_ordering(self):
        self.client.force_authenticate(self.user)
        response = self.client.get(self.bookings_url, {"status": "unknown", "ordering": "user"})
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(set(response.data), {"status", "ordering"})

    def test_review_is_forbidden_until_booking_is_completed(self):
        self.client.force_authenticate(self.user)
        booking = Booking.objects.get(user=self.user)
        url = reverse("booking-review", args=[booking.pk])
        for booking_status in (Booking.Status.NEW, Booking.Status.SCHEDULED, Booking.Status.CANCELLED):
            booking.status = booking_status
            booking.save(update_fields=["status"])
            response = self.client.post(url, {"rating": 5, "text": "Отличный зал."}, format="json")
            self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        self.assertFalse(Review.objects.filter(booking=booking).exists())

    def test_review_for_foreign_completed_booking_is_hidden(self):
        self.client.force_authenticate(self.user)
        booking = Booking.objects.get(user=self.other)
        booking.status = Booking.Status.COMPLETED
        booking.save(update_fields=["status"])
        response = self.client.post(
            reverse("booking-review", args=[booking.pk]),
            {"rating": 5, "text": "Отличный зал."}, format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertFalse(Review.objects.filter(booking=booking).exists())

    def test_review_rejects_invalid_rating_and_blank_text(self):
        self.client.force_authenticate(self.user)
        booking = Booking.objects.get(user=self.user)
        booking.status = Booking.Status.COMPLETED
        booking.save(update_fields=["status"])
        url = reverse("booking-review", args=[booking.pk])
        for rating in (0, 6, 1.5):
            with self.subTest(rating=rating):
                response = self.client.post(url, {"rating": rating, "text": "  "}, format="json")
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                self.assertEqual(set(response.data), {"rating", "text"})

    def test_owner_can_leave_one_review_visible_in_detail_and_list(self):
        self.client.force_authenticate(self.user)
        booking = Booking.objects.get(user=self.user)
        foreign = Booking.objects.get(user=self.other)
        booking.status = Booking.Status.COMPLETED
        booking.save(update_fields=["status"])
        url = reverse("booking-review", args=[booking.pk])
        payload = {"rating": 5, "text": "Отличный зал.", "author": self.other.pk, "booking": foreign.pk}
        response = self.client.post(url, payload, format="json")
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        saved = Review.objects.get(pk=response.data["id"])
        self.assertEqual(saved.author, self.user)
        self.assertEqual(saved.booking, booking)

        detail = self.client.get(reverse("booking-detail", args=[booking.pk]))
        listing = self.client.get(self.bookings_url)
        self.assertEqual(detail.data["review"], response.data)
        self.assertEqual(listing.data["results"][0]["review"], response.data)
        duplicate = self.client.post(url, {**payload, "rating": 1}, format="json")
        self.assertEqual(duplicate.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(Review.objects.filter(booking=booking).count(), 1)
        saved.refresh_from_db()
        self.assertEqual(saved.rating, 5)

    def test_booking_end_time_must_fit_supported_datetime_range(self):
        self.client.force_authenticate(self.user)
        response = self.client.post(
            self.bookings_url,
            {**self.payload, "start_at": "9999-12-31T23:59:00+03:00", "duration_minutes": 60},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("start_at", response.data)
