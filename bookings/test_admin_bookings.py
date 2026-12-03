from datetime import timedelta
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.test import TestCase
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient

from .models import Booking, BookingStatusHistory, Room


class AdminBookingsTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        User = get_user_model()
        cls.first = User.objects.create_user(username="visitor1")
        cls.second = User.objects.create_user(username="visitor2")
        cls.admin = User.objects.create_user(username="administrator", is_staff=True)
        cls.room = Room.objects.create(name="Зал", room_type="classroom", capacity=20)
        cls.a = Booking.objects.create(user=cls.first, room=cls.room, start_at=timezone.now() + timedelta(days=1), payment_method="sbp")
        cls.b = Booking.objects.create(user=cls.second, room=cls.room, start_at=timezone.now() + timedelta(days=2), payment_method="sbp")

    def setUp(self):
        self.client = APIClient()
        self.list_url = reverse("admin-booking-list")

    def change(self, booking, status):
        return self.client.patch(reverse("admin-booking-change-status", args=[booking.pk]), {"status": status}, format="json")

    def test_guest_cannot_access_admin(self):
        self.assertEqual(self.client.get(self.list_url).status_code, 401)

    def test_visitors_cannot_list_or_change_any_status(self):
        for user in (self.first, self.second):
            self.client.force_authenticate(user)
            self.assertEqual(self.client.get(self.list_url).status_code, 403)
            self.assertEqual(self.change(self.a, "scheduled").status_code, 403)
            self.assertEqual(self.client.get(reverse("admin-booking-history", args=[self.a.pk])).status_code, 403)
        self.assertFalse(BookingStatusHistory.objects.exists())

    def test_visitor_cannot_patch_own_or_other_booking(self):
        self.client.force_authenticate(self.first)
        for booking in (self.a, self.b):
            self.assertIn(self.client.patch(reverse("booking-detail", args=[booking.pk]), {"status": "completed"}, format="json").status_code, (404, 405))
        self.assertFalse(BookingStatusHistory.objects.exists())

    def test_admin_lists_both_visitors(self):
        self.client.force_authenticate(self.admin)
        response = self.client.get(self.list_url)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 2)
        self.assertEqual({x["username"] for x in response.data["results"]}, {"visitor1", "visitor2"})

    def test_transition_and_history(self):
        self.client.force_authenticate(self.admin)
        self.assertEqual(self.change(self.a, "scheduled").status_code, 200)
        self.assertEqual(self.change(self.a, "completed").status_code, 200)
        entries = list(BookingStatusHistory.objects.filter(booking=self.a).order_by("pk"))
        self.assertEqual([(e.old_status, e.new_status, e.changed_by) for e in entries], [("new", "scheduled", self.admin), ("scheduled", "completed", self.admin)])
        self.assertTrue(all(e.changed_at for e in entries))
        self.assertEqual(len(self.client.get(reverse("admin-booking-history", args=[self.a.pk])).data), 2)

    def test_skip_and_repeat_and_reverse_rejected_without_history(self):
        self.client.force_authenticate(self.admin)
        self.assertEqual(self.change(self.a, "completed").status_code, 400)
        self.assertEqual(self.change(self.a, "new").status_code, 400)
        self.assertEqual(BookingStatusHistory.objects.count(), 0)
        self.change(self.a, "scheduled")
        self.assertEqual(self.change(self.a, "new").status_code, 400)
        self.change(self.a, "completed")
        self.assertEqual(self.change(self.a, "completed").status_code, 400)
        self.assertEqual(BookingStatusHistory.objects.count(), 2)

    def test_unknown_status_and_missing_booking(self):
        self.client.force_authenticate(self.admin)
        self.assertEqual(self.change(self.a, "bad").status_code, 400)
        self.assertEqual(self.client.patch(reverse("admin-booking-change-status", args=[9999]), {"status": "scheduled"}, format="json").status_code, 404)
        self.assertEqual(BookingStatusHistory.objects.count(), 0)

    def test_counts_are_aggregated_across_pages(self):
        self.client.force_authenticate(self.admin)
        for i in range(10):
            Booking.objects.create(user=self.first, room=self.room, start_at=timezone.now() + timedelta(days=i+4), payment_method="sbp")
        self.change(self.a, "scheduled")
        data = self.client.get(reverse("admin-booking-counts")).data
        self.assertEqual(data["new"], 11)
        self.assertEqual(data["scheduled"], 1)
        self.assertEqual(data["completed"], 0)

    def test_search_and_filter(self):
        self.client.force_authenticate(self.admin)
        self.change(self.a, "scheduled")
        self.assertEqual(self.client.get(self.list_url, {"search": "visitor1", "status": "scheduled"}).data["count"], 1)
        self.assertEqual(self.client.get(self.list_url, {"search": "visitor2", "status": "scheduled"}).data["count"], 0)
        self.assertEqual(self.client.get(self.list_url, {"date": "bad"}).status_code, 400)

    def test_bulk_partial_and_duplicate_validation(self):
        self.client.force_authenticate(self.admin)
        self.change(self.b, "scheduled")
        url = reverse("admin-booking-bulk-status")
        response = self.client.post(url, {"ids": [self.a.pk, self.b.pk, 9999], "status": "scheduled"}, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data["updated"]), 1)
        self.assertEqual(len(response.data["errors"]), 2)
        self.assertEqual(BookingStatusHistory.objects.count(), 2)
        self.assertEqual(self.client.post(url, {"ids": [self.a.pk, self.a.pk], "status": "completed"}, format="json").status_code, 400)

    def test_rollback_when_history_fails(self):
        self.client.force_authenticate(self.admin)
        with patch("bookings.views.BookingStatusHistory.objects.create", side_effect=RuntimeError("failure")):
            with self.assertRaises(RuntimeError):
                self.change(self.a, "scheduled")
        self.a.refresh_from_db()
        self.assertEqual(self.a.status, "new")
        self.assertFalse(BookingStatusHistory.objects.exists())

    def test_cancel_is_recorded_and_cannot_be_advanced(self):
        self.client.force_authenticate(self.first)
        self.assertEqual(self.client.post(reverse("booking-cancel", args=[self.a.pk])).status_code, 200)
        self.assertTrue(BookingStatusHistory.objects.filter(booking=self.a, old_status="new", new_status="cancelled", changed_by=self.first).exists())
        self.client.force_authenticate(self.admin)
        self.assertEqual(self.change(self.a, "scheduled").status_code, 400)
        self.assertEqual(BookingStatusHistory.objects.count(), 1)
