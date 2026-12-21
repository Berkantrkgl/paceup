import datetime as dt

from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework.test import APITestCase

from apps.programs.models import Program, Workout

User = get_user_model()


class RestartProgramTests(APITestCase):
    """POST /programs/:id/restart/ — planı seçilen tarihten kopyalayıp aktif yapar."""

    def setUp(self):
        self.user = User.objects.create_user(username="a", email="a@x.com", password="pw123456")
        self.other = User.objects.create_user(username="b", email="b@x.com", password="pw123456")
        start = dt.date(2026, 9, 7)  # pazartesi
        self.old = Program.objects.create(
            user=self.user, title="İlk 10K", goal="10K", start_date=start,
            end_date=start + dt.timedelta(days=13), duration_weeks=2,
            running_days=[0, 3], status="inactive",
        )
        for d, kind in ((0, "easy"), (3, "long"), (7, "easy"), (10, "long")):
            Workout.objects.create(
                program=self.old, title=kind, workout_type=kind,
                scheduled_date=start + dt.timedelta(days=d), planned_distance=5,
                status="completed", is_completed=True,
            )
        self.active = Program.objects.create(
            user=self.user, title="Şu anki", goal="5K", start_date=start,
            end_date=start, duration_weeks=1, status="active",
        )
        self.url = f"/api/programs/{self.old.id}/restart/"

    def next_monday(self):
        today = timezone.localdate()
        return today + dt.timedelta(days=7 - today.weekday())

    def test_restart_copies_runs_shifted_and_activates(self):
        self.client.force_authenticate(self.user)
        start = self.next_monday()
        res = self.client.post(self.url, {"start_date": start.isoformat()}, format="json")
        self.assertEqual(res.status_code, 201)
        copy = Program.objects.get(id=res.data["id"])
        self.assertEqual(copy.status, "active")
        self.assertEqual(copy.start_date, start)
        self.assertEqual(copy.end_date, start + dt.timedelta(days=13))
        self.assertEqual(copy.running_days, [0, 3])
        dates = sorted(w.scheduled_date for w in copy.workouts.all())
        self.assertEqual(dates[0], start)
        self.assertEqual(dates[-1], start + dt.timedelta(days=10))
        self.assertFalse(copy.workouts.filter(is_completed=True).exists())
        self.assertEqual(copy.total_workouts_count, 4)
        # Eski plan geçmişte kalır, önceki aktif plan arşive kalkar
        self.old.refresh_from_db(); self.active.refresh_from_db()
        self.assertEqual(self.old.status, "inactive")
        self.assertEqual(self.old.workouts.count(), 4)
        self.assertEqual(self.active.status, "inactive")

    def test_rejects_past_and_bad_dates(self):
        self.client.force_authenticate(self.user)
        past = timezone.localdate() - dt.timedelta(days=5)
        self.assertEqual(self.client.post(self.url, {"start_date": past.isoformat()}, format="json").status_code, 400)
        self.assertEqual(self.client.post(self.url, {"start_date": "yarın"}, format="json").status_code, 400)
        self.assertEqual(Program.objects.filter(user=self.user).count(), 2)

    def test_cannot_restart_someone_elses_plan(self):
        self.client.force_authenticate(self.other)
        res = self.client.post(self.url, {"start_date": self.next_monday().isoformat()}, format="json")
        self.assertEqual(res.status_code, 404)
        self.assertEqual(Program.objects.count(), 2)


class ApplyChangesTests(APITestCase):
    """POST /programs/:id/apply_changes/ — Pacer'ın aktif plandaki değişiklikleri."""

    def setUp(self):
        self.user = User.objects.create_user(username="c", email="c@x.com", password="pw123456")
        self.other = User.objects.create_user(username="d", email="d@x.com", password="pw123456")
        today = timezone.localdate()
        self.d = lambda n: today + dt.timedelta(days=n)
        self.plan = Program.objects.create(
            user=self.user, title="10K", goal="10K", start_date=self.d(-7),
            end_date=self.d(14), duration_weeks=3, status="active",
        )
        self.done = Workout.objects.create(
            program=self.plan, title="done", workout_type="easy", scheduled_date=self.d(-2),
            planned_distance=5, status="completed", is_completed=True,
        )
        self.easy = Workout.objects.create(
            program=self.plan, title="easy", workout_type="easy", scheduled_date=self.d(2),
            planned_distance=5, target_pace_seconds=360,
        )
        self.long = Workout.objects.create(
            program=self.plan, title="long", workout_type="long", scheduled_date=self.d(6),
            planned_distance=12, target_pace_seconds=380,
        )
        self.url = f"/api/programs/{self.plan.id}/apply_changes/"

    def post(self, changes, user=None):
        self.client.force_authenticate(user or self.user)
        return self.client.post(self.url, {"changes": changes}, format="json")

    def test_move_update_remove_add(self):
        res = self.post([
            {"action": "move", "workout_id": str(self.long.id), "date": self.d(5).isoformat()},
            {"action": "update", "workout_id": str(self.easy.id), "distance_km": 3, "workout_type": "easy"},
            {"action": "add", "date": self.d(20).isoformat(), "workout_type": "tempo", "distance_km": 6, "title": "Tempo"},
        ])
        self.assertEqual(res.status_code, 200, res.data)
        self.long.refresh_from_db(); self.easy.refresh_from_db(); self.plan.refresh_from_db()
        self.assertEqual(self.long.scheduled_date, self.d(5))
        self.assertEqual(self.easy.planned_distance, 3)
        self.assertEqual(self.easy.planned_duration, 20)  # 3 km × 6:00 = 18 → 20
        self.assertEqual(self.plan.end_date, self.d(20))
        self.assertEqual(self.plan.total_workouts_count, 4)
        res = self.post([{"action": "remove", "workout_id": str(self.easy.id)}])
        self.assertEqual(res.status_code, 200)
        self.assertFalse(Workout.objects.filter(id=self.easy.id).exists())

    def test_completed_and_past_are_refused(self):
        self.assertEqual(self.post([{"action": "remove", "workout_id": str(self.done.id)}]).status_code, 400)
        self.assertEqual(
            self.post([{"action": "move", "workout_id": str(self.easy.id), "date": self.d(-5).isoformat()}]).status_code,
            400,
        )

    def test_collision_applies_nothing(self):
        res = self.post([
            {"action": "update", "workout_id": str(self.easy.id), "distance_km": 9},
            {"action": "move", "workout_id": str(self.long.id), "date": self.d(2).isoformat()},
        ])
        self.assertEqual(res.status_code, 400)
        self.easy.refresh_from_db(); self.long.refresh_from_db()
        self.assertEqual(self.easy.planned_distance, 5)
        self.assertEqual(self.long.scheduled_date, self.d(6))

    def test_other_user_and_inactive_plan(self):
        res = self.post([{"action": "remove", "workout_id": str(self.easy.id)}], user=self.other)
        self.assertEqual(res.status_code, 404)
        self.plan.status = "inactive"; self.plan.save()
        self.assertEqual(self.post([{"action": "remove", "workout_id": str(self.easy.id)}]).status_code, 400)


class ApplyChangesRescheduleLimitTests(ApplyChangesTests):
    """Taşıma ücretsiz kullanıcının aylık erteleme hakkından düşer (bir istek = bir hak)."""

    def test_move_uses_one_reschedule_and_limit_blocks(self):
        self.user.is_premium = False
        self.user.save()
        start = self.user.get_remaining_reschedules()
        move = lambda n: {"action": "move", "workout_id": str(self.long.id), "date": self.d(n).isoformat()}
        self.assertEqual(self.post([move(7), {"action": "update", "workout_id": str(self.easy.id), "distance_km": 4}]).status_code, 200)
        self.user.refresh_from_db()
        self.assertEqual(self.user.get_remaining_reschedules(), start - 1)
        # hafifletme hak harcamaz
        self.assertEqual(self.post([{"action": "update", "workout_id": str(self.easy.id), "distance_km": 3}]).status_code, 200)
        self.user.refresh_from_db()
        self.assertEqual(self.user.get_remaining_reschedules(), start - 1)
        self.user.reschedules_used_this_month = 2
        self.user.save()
        res = self.post([move(8)])
        self.assertEqual(res.status_code, 403)
        self.assertEqual(res.data["code"], "reschedule_limit")
        self.long.refresh_from_db()
        self.assertEqual(self.long.scheduled_date, self.d(7))
