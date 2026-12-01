from datetime import timedelta

from django.contrib.auth import get_user_model
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from .models import Booking, Room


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
        for user in (cls.user, cls.other):
            Booking.objects.create(
                user=user, room=cls.room, start_at=cls.future, payment_method="sbp"
            )

    def setUp(self):
        self.rooms_url = reverse("room-list")
        self.bookings_url = reverse("booking-list")
        self.payload = {
            "room": self.room.pk,
            "start_at": self.future.isoformat(),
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
