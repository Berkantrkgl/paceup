from django.utils import timezone
from rest_framework.test import APITestCase

from apps.users.models import User


class StatsChartsTests(APITestCase):
    """İstatistik grafiği: v1'in kullandığı biçim korunur, v2 için yıl ve ek alanlar gelir."""

    def setUp(self):
        self.user = User.objects.create(email="stats@test.local", username="stats")
        self.client.force_authenticate(self.user)

    def test_week_shape_unchanged(self):
        res = self.client.get("/api/stats/charts/?period=week")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(len(res.data["labels"]), 7)
        self.assertEqual(len(res.data["datasets"][0]["data"]), 7)
        self.assertEqual(len(res.data["pace_data"]), 7)

    def test_year_has_daily_dates_and_totals(self):
        res = self.client.get("/api/stats/charts/?period=year")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(len(res.data["dates"]), 365)
        self.assertEqual(res.data["dates"][-1], str(timezone.now().date()))
        self.assertEqual(len(res.data["durations"]), 365)
        self.assertEqual(len(res.data["counts"]), 365)
