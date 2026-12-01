from datetime import timedelta
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.contrib.auth.hashers import make_password
from django.contrib.auth.models import Group
from django.core.cache import cache
from django.test import override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient, APITestCase

from .apps import ADMIN_GROUP
from .models import PasswordResetCode
from .views import REFRESH_COOKIE


User = get_user_model()


class AccountAPITests(APITestCase):
    def setUp(self):
        cache.clear()
        self.registration = {
            "username": "guest2026",
            "password": "ConferenceGuest!56",
            "full_name": "Иванов Иван Иванович",
            "phone": "8(900)123-45-67",
            "email": "visitor@example.test",
        }
        self.credentials = {key: self.registration[key] for key in ("username", "password")}

    def register(self, **fields):
        return self.client.post(reverse("register"), {**self.registration, **fields}, format="json")

    def login(self, **fields):
        return self.client.post(reverse("login"), {**self.credentials, **fields}, format="json")

    def check_rejected(self, field, value, message):
        response = self.register(**{field: value})
        self.assertEqual(response.status_code, 400)
        self.assertIn(message, response.data[field][0])
        self.assertFalse(User.objects.filter(username=self.registration["username"]).exists())

    def test_registration_returns_profile_without_password(self):
        response = self.register(role="admin", is_staff=True)

        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data["role"], "visitor")
        self.assertEqual(response.data["full_name"], self.registration["full_name"])
        self.assertEqual(response.data["phone"], self.registration["phone"])
        self.assertNotIn("password", response.data)
        self.assertFalse(User.objects.get(username=self.credentials["username"]).is_staff)

    def test_empty_form_reports_all_five_fields(self):
        response = self.client.post(reverse("register"), {}, format="json")

        self.assertEqual(response.status_code, 400)
        self.assertEqual(set(response.data), set(self.registration))

    def test_duplicate_login(self):
        self.assertEqual(self.register().status_code, 201)
        response = self.register()

        self.assertEqual(response.status_code, 400)
        self.assertIn("уже занят", response.data["username"][0])

    def test_username_with_cyrillic(self):
        self.check_rejected("username", "логин2026", "латинские")

    def test_username_too_short(self):
        self.check_rejected("username", "abc12", "не менее 6")

    def test_password_with_seven_characters(self):
        self.check_rejected("password", "A8bz!71", "не менее 8")

    def test_invalid_email(self):
        self.check_rejected("email", "mail-no-domain", "корректный адрес")

    def test_invalid_phone(self):
        self.check_rejected("phone", "+79001234567", "8(XXX)XXX-XX-XX")

    def test_empty_full_name(self):
        self.check_rejected("full_name", "  ", "Введите ФИО")

    def test_full_name_with_latin_letters(self):
        self.check_rejected("full_name", "Ivan Petrov", "кириллицу")

    def test_profile_requires_jwt_even_with_django_session(self):
        self.register()
        user = User.objects.get(username=self.credentials["username"])
        self.client.force_login(user)

        response = self.client.get(reverse("me"))

        self.assertEqual(response.status_code, 401)

    def test_incorrect_password(self):
        self.register()
        response = self.login(password="incorrect")

        self.assertEqual(response.status_code, 401)
        self.assertIn("Неверный логин или пароль", response.data["detail"])
        self.assertNotIn(REFRESH_COOKIE, response.cookies)

    def test_login_and_refresh(self):
        self.register()
        login = self.login()

        self.assertEqual(login.status_code, 200)
        self.assertNotIn("refresh", login.data)
        self.assertTrue(login.cookies[REFRESH_COOKIE]["httponly"])
        self.assertEqual(login.cookies[REFRESH_COOKIE]["samesite"], "Lax")
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {login.data['access']}")
        profile = self.client.get(reverse("me"))

        self.assertEqual(profile.status_code, 200)
        self.assertEqual(profile.data["email"], self.registration["email"])
        refresh = self.client.post(reverse("token-refresh"))
        self.assertEqual(refresh.status_code, 200)
        self.assertIn("access", refresh.data)

    def test_logout_revokes_access_and_refresh(self):
        self.register()
        login = self.login()
        old_refresh = login.cookies[REFRESH_COOKIE].value
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {login.data['access']}")

        response = self.client.post(reverse("logout"))

        self.assertEqual(response.status_code, 204)
        self.assertEqual(response.cookies[REFRESH_COOKIE]["max-age"], 0)
        self.assertEqual(self.client.get(reverse("me")).status_code, 401)
        self.client.cookies[REFRESH_COOKIE] = old_refresh
        self.assertEqual(self.client.post(reverse("token-refresh")).status_code, 401)

    def test_csrf_required_for_cookie_session_actions(self):
        self.register()
        browser = APIClient(enforce_csrf_checks=True)

        attempted_login = browser.post(reverse("login"), self.credentials, format="json")
        self.assertEqual(attempted_login.status_code, 403)
        self.assertIn("detail", attempted_login.json())
        csrf = browser.get(reverse("csrf")).json()["csrfToken"]
        login = browser.post(reverse("login"), self.credentials, format="json", HTTP_X_CSRFTOKEN=csrf)

        self.assertEqual(login.status_code, 200)
        self.assertEqual(browser.post(reverse("token-refresh")).status_code, 403)
        self.assertEqual(browser.post(reverse("logout")).status_code, 403)
        rotated = browser.get(reverse("csrf")).json()["csrfToken"]
        self.assertEqual(
            browser.post(reverse("logout"), HTTP_X_CSRFTOKEN=rotated).status_code, 204
        )

    @override_settings(
        CORS_ALLOWED_ORIGINS=["http://127.0.0.1:5173"],
        CSRF_TRUSTED_ORIGINS=["http://127.0.0.1:5173"],
    )
    def test_cors_preflight_allows_frontend_and_denies_another_origin(self):
        approved = self.client.options(
            reverse("login"),
            HTTP_ORIGIN="http://127.0.0.1:5173",
            HTTP_ACCESS_CONTROL_REQUEST_METHOD="POST",
        )
        self.assertEqual(approved["Access-Control-Allow-Origin"], "http://127.0.0.1:5173")
        self.assertEqual(approved["Access-Control-Allow-Credentials"], "true")
        unapproved = self.client.options(
            reverse("login"), HTTP_ORIGIN="https://other.example.test",
            HTTP_ACCESS_CONTROL_REQUEST_METHOD="POST",
        )
        self.assertNotIn("Access-Control-Allow-Origin", unapproved)

    def test_administrator_group_and_role(self):
        admin = User.objects.create_user(username="admin2026", password=self.credentials["password"], is_staff=True)
        admin.groups.add(Group.objects.get(name=ADMIN_GROUP))

        self.assertTrue(admin.has_perm("bookings.change_booking"))
        self.assertEqual(self.login(username=admin.username).data["user"]["role"], "admin")


@override_settings(DEBUG=True)
class PasswordResetTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.identity = {"username": "guest2026", "email": "visitor@example.test"}
        self.user = User.objects.create_user(password="OriginalPassword!82", **self.identity)
        self.new_password = "ChangedPassword!54"

    def reset(self, code="234567"):
        return self.client.post(reverse("reset-confirm"), {
            **self.identity, "code": code, "password": self.new_password,
        }, format="json")

    @patch("accounts.recovery.randbelow", return_value=234567)
    def test_code_logged_only_on_server_single_use_and_revokes_jwt(self, _):
        login = self.client.post(reverse("login"), {
            "username": self.user.username, "password": "OriginalPassword!82",
        }, format="json")
        with self.assertLogs("accounts", level="INFO") as logs:
            with self.captureOnCommitCallbacks(execute=True):
                response = self.client.post(reverse("reset-request"), self.identity, format="json")

        self.assertEqual(response.status_code, 200)
        self.assertIn("234567", logs.output[0])
        self.assertNotIn("234567", response.content.decode())
        self.assertNotEqual(PasswordResetCode.objects.get(user=self.user).digest, "234567")
        self.assertEqual(self.reset().status_code, 204)
        self.assertEqual(self.reset().status_code, 400)
        self.user.refresh_from_db()
        self.assertTrue(self.user.check_password(self.new_password))
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {login.data['access']}")
        self.assertEqual(self.client.get(reverse("me")).status_code, 401)
        self.assertEqual(self.client.post(reverse("token-refresh")).status_code, 401)

    def test_wrong_code_and_attempt_limit(self):
        record = PasswordResetCode.objects.create(
            user=self.user, digest=make_password("234567"),
            expires_at=timezone.now() + timedelta(minutes=10), attempts=4,
        )
        self.assertEqual(self.reset("123456").status_code, 400)
        record.refresh_from_db()
        self.assertEqual(record.attempts, 5)
        self.assertEqual(self.reset().status_code, 400)

    def test_expired_code(self):
        PasswordResetCode.objects.create(
            user=self.user, digest=make_password("234567"),
            expires_at=timezone.now() - timedelta(seconds=1),
        )
        self.assertEqual(self.reset().status_code, 400)

    def test_unknown_account_returns_same_message_without_code(self):
        response = self.client.post(reverse("reset-request"), {
            **self.identity, "email": "wrong@example.test",
        }, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertFalse(PasswordResetCode.objects.exists())

    @override_settings(DEBUG=False)
    def test_recovery_is_disabled_outside_debug(self):
        self.assertEqual(self.client.post(reverse("reset-request"), self.identity, format="json").status_code, 404)


class AuthRateLimitTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.user = User.objects.create_user(username="visitorlimit", password="ConferencePass!57")

    def login(self, password="wrong", url="login", ip="127.0.0.1"):
        return self.client.post(
            reverse(url),
            {"username": self.user.username, "password": password},
            format="json",
            REMOTE_ADDR=ip,
        )

    def register(self, **payload):
        return self.client.post(reverse("register"), payload, format="json")

    def assert_cooldown(self, response, seconds):
        self.assertEqual(response.status_code, 429)
        self.assertEqual(response.data["retry_after"], seconds)
        self.assertEqual(response["Retry-After"], str(seconds))

    def test_login_alias_shares_cooldown_and_wait_expires(self):
        now = timezone.now()
        with patch("accounts.rate_limit.timezone.now", return_value=now):
            for _ in range(4):
                self.assertEqual(self.login().status_code, 401)
            self.assert_cooldown(self.login(url="token"), 60)
            self.assertEqual(self.login(ip="127.0.0.2").status_code, 401)

        with patch("accounts.rate_limit.timezone.now", return_value=now + timedelta(seconds=20)):
            self.assert_cooldown(self.login("ConferencePass!57"), 40)

        with patch("accounts.rate_limit.timezone.now", return_value=now + timedelta(seconds=60)):
            self.assertEqual(self.login("ConferencePass!57").status_code, 200)

    def test_invalid_registration_is_limited_separately(self):
        for _ in range(4):
            self.assertEqual(self.register().status_code, 400)
        self.assert_cooldown(self.register(), 60)
        self.assert_cooldown(self.register(
            username="freshvisitor", password="FreshConference!27",
            full_name="Иван Петров", phone="8(900)123-45-67", email="visitor@example.test",
        ), 60)
        self.assertEqual(self.login("ConferencePass!57").status_code, 200)

    def test_success_and_failure_window_reset_counters(self):
        now = timezone.now()
        with patch("accounts.rate_limit.timezone.now", return_value=now):
            for _ in range(4):
                self.assertEqual(self.login().status_code, 401)
            self.assertEqual(self.login("ConferencePass!57").status_code, 200)
            for _ in range(4):
                self.assertEqual(self.login().status_code, 401)

        with patch("accounts.rate_limit.timezone.now", return_value=now + timedelta(minutes=5)):
            self.assertEqual(self.login().status_code, 401)
