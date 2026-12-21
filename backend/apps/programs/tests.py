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
