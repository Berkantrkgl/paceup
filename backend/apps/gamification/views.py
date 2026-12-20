from rest_framework import viewsets, permissions
from apps.gamification.models import Achievement
from apps.gamification.serializers import AchievementSerializer

# Salt okunur: kayıtlar yalnızca sunucu tarafında (signal/cron) oluşur.
# Yazılabilir olduğunda başkasının adına Achievement — ve push — üretilebiliyordu.
class AchievementViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = AchievementSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        return Achievement.objects.filter(user=self.request.user)