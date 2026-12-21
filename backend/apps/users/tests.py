"""Güvenlik regresyon testleri: bir kullanıcının başka bir kullanıcının
verisine erişememesi / değiştirememesi ve kayıt akışının şifreyi saklaması."""
from datetime import date
from unittest import mock

from rest_framework.test import APITestCase
from rest_framework_simplejwt.tokens import RefreshToken

from apps.gamification.models import Achievement
from apps.programs.models import Program, Workout
from apps.users.models import ChatSession, User


def make_user(email):
    user = User.objects.create(email=email)
    user.set_password("pw-123456")
    user.save()
    return user


def make_program(user):
    return Program.objects.create(
        user=user, title="P", goal="10K",
        start_date=date(2026, 1, 1), end_date=date(2026, 2, 1), duration_weeks=4,
    )


def make_workout(program):
    return Workout.objects.create(
        program=program, title="W", workout_type="easy",
        scheduled_date=date(2026, 1, 2),
    )


class SecurityTestCase(APITestCase):
    def setUp(self):
        self.alice = make_user("alice@example.com")
        self.bob = make_user("bob@example.com")
        self.auth(self.alice)

    def auth(self, user):
        token = RefreshToken.for_user(user).access_token
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")


class UserEndpointTests(SecurityTestCase):
    def test_cannot_list_users(self):
        self.assertEqual(self.client.get("/api/users/").status_code, 405)

    def test_cannot_read_update_or_delete_another_user(self):
        url = f"/api/users/{self.bob.id}/"
        self.assertEqual(self.client.get(url).status_code, 404)
        self.assertEqual(self.client.patch(url, {"first_name": "x"}).status_code, 404)
        self.assertEqual(self.client.delete(url).status_code, 404)
        self.bob.refresh_from_db()
        self.assertNotEqual(self.bob.first_name, "x")

    def test_me_still_works(self):
        res = self.client.get("/api/users/me/")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["email"], "alice@example.com")
        self.assertNotIn("password", res.data)
        res = self.client.patch("/api/users/me/", {"first_name": "Alice"}, format="json")
        self.assertEqual(res.status_code, 200)

    def test_me_cannot_change_email_or_password(self):
        res = self.client.patch("/api/users/me/", {"email": "new@example.com"}, format="json")
        self.assertEqual(res.status_code, 400)
        self.client.patch("/api/users/me/", {"password": "hijacked-1"}, format="json")
        self.alice.refresh_from_db()
        self.assertEqual(self.alice.email, "alice@example.com")
        self.assertTrue(self.alice.check_password("pw-123456"))


class RegistrationTests(APITestCase):
    def test_register_stores_password_and_login_works(self):
        res = self.client.post("/api/users/", {
            "email": "new@example.com", "password": "secret-99",
            "first_name": "N", "last_name": "U",
        }, format="json")
        self.assertEqual(res.status_code, 201)
        self.assertIn("access", res.data)
        self.assertNotIn("password", res.data)
        res = self.client.post("/api/token/", {
            "email": "new@example.com", "password": "secret-99",
        }, format="json")
        self.assertEqual(res.status_code, 200)

    def test_register_requires_password(self):
        res = self.client.post("/api/users/", {"email": "x@example.com"}, format="json")
        self.assertEqual(res.status_code, 400)


class OwnershipTests(SecurityTestCase):
    def test_cannot_post_result_for_another_users_workout(self):
        bob_workout = make_workout(make_program(self.bob))
        res = self.client.post("/api/results/", {
            "workout": str(bob_workout.id), "actual_distance": 5, "actual_duration": 30,
        }, format="json")
        self.assertEqual(res.status_code, 400)
        bob_workout.refresh_from_db()
        self.assertFalse(bob_workout.is_completed)

    def test_can_post_result_for_own_workout_once(self):
        own = make_workout(make_program(self.alice))
        body = {"workout": str(own.id), "actual_distance": 5, "actual_duration": 30}
        self.assertEqual(self.client.post("/api/results/", body, format="json").status_code, 201)
        self.assertEqual(self.client.post("/api/results/", body, format="json").status_code, 400)

    def test_cannot_move_workout_into_another_users_program(self):
        own = make_workout(make_program(self.alice))
        bob_program = make_program(self.bob)
        res = self.client.patch(f"/api/workouts/{own.id}/", {"program": str(bob_program.id)}, format="json")
        self.assertEqual(res.status_code, 400)

    def test_achievements_and_notifications_are_read_only(self):
        before = Achievement.objects.filter(user=self.bob).count()
        res = self.client.post("/api/achievements/", {
            "user": str(self.bob.id), "title": "spam", "achievement_type": "distance",
        }, format="json")
        self.assertEqual(res.status_code, 405)
        self.assertEqual(Achievement.objects.filter(user=self.bob).count(), before)
        self.assertEqual(self.client.post("/api/notifications/", {}, format="json").status_code, 405)
        self.assertEqual(self.client.get("/api/achievements/").status_code, 200)

    def test_cannot_claim_another_users_chat_thread(self):
        ChatSession.objects.create(user=self.bob, thread_id="thread-bob")
        res = self.client.post("/api/users/register_chat_session/", {"thread_id": "thread-bob"}, format="json")
        self.assertEqual(res.status_code, 403)
        self.assertEqual(ChatSession.objects.get(thread_id="thread-bob").user, self.bob)
        res = self.client.post("/api/users/register_chat_session/", {"thread_id": "thread-alice"}, format="json")
        self.assertEqual(res.status_code, 200)
        res = self.client.post("/api/users/register_chat_session/", {"thread_id": "thread-alice"}, format="json")
        self.assertEqual(res.status_code, 200)


class GoogleSignInTests(APITestCase):
    def google(self, **claims):
        info = {"email": "john@icloud.com", "email_verified": True, **claims}
        with mock.patch("apps.users.views.google_id_token.verify_oauth2_token", return_value=info):
            return self.client.post("/api/auth/google/", {"id_token": "t"}, format="json")

    def test_username_collision_does_not_500(self):
        make_user("john@gmail.com")  # username "john"
        res = self.google()
        self.assertEqual(res.status_code, 200)
        self.assertTrue(res.data["created"])
        self.assertNotEqual(User.objects.get(email="john@icloud.com").username, "john")

    def test_unverified_google_email_is_rejected(self):
        self.assertEqual(self.google(email_verified=False).status_code, 401)


class TokenUsageTests(SecurityTestCase):
    def test_client_report_no_longer_counts(self):
        res = self.client.post("/api/users/update_token_usage/", {"tokens_used": 999}, format="json")
        self.assertEqual(res.status_code, 200)
        self.alice.refresh_from_db()
        self.assertEqual(self.alice.total_tokens_used or 0, 0)
        self.assertTrue(res.data["can_use_chat"])

    def test_record_requires_internal_signature(self):
        url = "/api/users/record_token_usage/"
        self.assertEqual(self.client.post(url, {"tokens_used": 10}, format="json").status_code, 403)
        res = self.client.post(url, {"tokens_used": 10}, format="json", HTTP_X_PACEUP_INTERNAL="wrong")
        self.assertEqual(res.status_code, 403)

    def test_signed_record_counts_and_closes_quota(self):
        from apps.users.serializers import TOKEN_LIMIT_FREE
        from apps.users.views import internal_usage_signature
        url = "/api/users/record_token_usage/"
        sig = internal_usage_signature()
        res = self.client.post(url, {"tokens_used": 100}, format="json", HTTP_X_PACEUP_INTERNAL=sig)
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["total_tokens_used"], 100)
        res = self.client.post(url, {"tokens_used": TOKEN_LIMIT_FREE}, format="json", HTTP_X_PACEUP_INTERNAL=sig)
        self.assertFalse(res.data["can_use_chat"])
        self.assertFalse(self.client.get("/api/users/me/").data["can_use_chat"])


class SocialTakeoverTests(APITestCase):
    """E-postayla önceden kayıt olan biri, gerçek sahip Google ile girince hesapta kalamaz."""

    def google(self, email):
        info = {"email": email, "email_verified": True}
        with mock.patch("apps.users.views.google_id_token.verify_oauth2_token", return_value=info):
            return self.client.post("/api/auth/google/", {"id_token": "t"}, format="json")

    def test_pre_registered_password_and_tokens_are_revoked(self):
        squatter = make_user("victim@example.com")
        old = RefreshToken.for_user(squatter)
        old_access = str(old.access_token)  # .access_token her çağrıda yeni token üretir
        import time; time.sleep(1.1)  # iat saniye çözünürlüğünde

        res = self.google("victim@example.com")
        self.assertEqual(res.status_code, 200)
        self.assertFalse(res.data["created"])

        squatter.refresh_from_db()
        self.assertFalse(squatter.has_usable_password())
        # eski access ve refresh token'lar artık geçmiyor
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {old_access}")
        self.assertEqual(self.client.get("/api/users/me/").status_code, 401)
        self.client.credentials()
        self.assertEqual(self.client.post("/api/token/refresh/", {"refresh": str(old)}, format="json").status_code, 401)
        # sosyal girişin verdiği yeni token'lar çalışıyor
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {res.data['access']}")
        self.assertEqual(self.client.get("/api/users/me/").status_code, 200)
        self.client.credentials()
        self.assertEqual(self.client.post("/api/token/refresh/", {"refresh": res.data["refresh"]}, format="json").status_code, 200)

    def test_admin_password_survives_social_sign_in(self):
        admin = make_user("owner@example.com")
        admin.is_staff = admin.is_superuser = True
        admin.save()
        self.assertEqual(self.google("owner@example.com").status_code, 200)
        admin.refresh_from_db()
        self.assertTrue(admin.check_password("pw-123456"))
        self.assertIsNone(admin.tokens_valid_after)

    def test_social_only_account_is_left_alone(self):
        self.google("social@example.com")
        user = User.objects.get(email="social@example.com")
        self.assertIsNone(user.tokens_valid_after)
        self.google("social@example.com")
        user.refresh_from_db()
        self.assertIsNone(user.tokens_valid_after)

    def test_existing_sessions_without_cutoff_keep_working(self):
        user = make_user("plain@example.com")
        refresh = RefreshToken.for_user(user)
        self.assertEqual(self.client.post("/api/token/refresh/", {"refresh": str(refresh)}, format="json").status_code, 200)


class AccountDeletionTests(SecurityTestCase):
    def test_deletes_revenuecat_payloads(self):
        from apps.users.models import RevenueCatWebhookEvent
        RevenueCatWebhookEvent.objects.create(event_id="e1", event_type="X", app_user_id=str(self.alice.id), raw_payload={"email": "a"})
        RevenueCatWebhookEvent.objects.create(event_id="e2", event_type="X", app_user_id=str(self.bob.id), raw_payload={})
        with mock.patch("apps.users.revenuecat.delete_revenuecat_customer"), \
             mock.patch("apps.users.langgraph_cleanup.delete_threads"), \
             mock.patch.object(User, "check_premium_status"):
            res = self.client.delete("/api/users/destroy_account/")
        self.assertEqual(res.status_code, 200)
        self.assertFalse(User.objects.filter(pk=self.alice.pk).exists())
        self.assertEqual(list(RevenueCatWebhookEvent.objects.values_list("event_id", flat=True)), ["e2"])

    def test_deletes_user_with_a_completed_workout(self):
        # Cascade antrenmanı sonucundan önce siler; sonucun post_delete sinyali bunu tolere etmeli
        from apps.activity.models import WorkoutResult
        workout = make_workout(make_program(self.alice))
        WorkoutResult.objects.create(user=self.alice, workout=workout, actual_distance=5, actual_duration=30)
        with mock.patch("apps.users.revenuecat.delete_revenuecat_customer"), \
             mock.patch("apps.users.langgraph_cleanup.delete_threads"), \
             mock.patch.object(User, "check_premium_status"):
            res = self.client.delete("/api/users/destroy_account/")
        self.assertEqual(res.status_code, 200)
        self.assertFalse(User.objects.filter(pk=self.alice.pk).exists())
        self.assertFalse(WorkoutResult.objects.filter(user_id=self.alice.pk).exists())

    def test_undoing_a_result_reopens_the_workout(self):
        # "Geri al": sonuç silinince antrenman yeniden planlı olur, sayaçlar geri düşer
        from apps.activity.models import WorkoutResult
        program = make_program(self.alice)
        workout = make_workout(program)
        result = WorkoutResult.objects.create(user=self.alice, workout=workout, actual_distance=5, actual_duration=30)
        workout.refresh_from_db()
        self.assertTrue(workout.is_completed)
        result.delete()
        workout.refresh_from_db(); program.refresh_from_db(); self.alice.refresh_from_db()
        self.assertFalse(workout.is_completed)
        self.assertEqual(workout.status, "scheduled")
        self.assertEqual(program.completed_workouts_count, 0)
        self.assertEqual(self.alice.total_workouts, 0)


class HardeningTests(APITestCase):
    def test_healthz_is_public(self):
        self.assertEqual(self.client.get("/healthz/").status_code, 200)

    def test_api_root_needs_auth(self):
        self.assertEqual(self.client.get("/api/").status_code, 401)

    def test_login_is_throttled_per_ip(self):
        from django.core.cache import cache
        cache.clear()
        codes = [
            self.client.post("/api/token/", {"email": "x@example.com", "password": "nope"}, format="json").status_code
            for _ in range(12)
        ]
        self.assertIn(429, codes)
        self.assertEqual(codes[0], 401)
        cache.clear()

    def test_profile_image_rejects_non_images_and_big_files(self):
        from django.core.files.uploadedfile import SimpleUploadedFile
        from apps.users.serializers import UserSerializer
        user = make_user("img@example.com")
        s = UserSerializer(user, data={"profile_image": SimpleUploadedFile("x.exe", b"MZ")}, partial=True)
        self.assertFalse(s.is_valid())
        s = UserSerializer()
        big = SimpleUploadedFile("big.jpg", b"0" * (5 * 1024 * 1024 + 1))
        with self.assertRaises(Exception):
            s.validate_profile_image(big)
        ok = SimpleUploadedFile("Ahmet Yılmaz kimlik.JPG", b"0")
        self.assertRegex(s.validate_profile_image(ok).name, r"^[0-9a-f]{32}\.jpg$")
