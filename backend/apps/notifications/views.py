from rest_framework import viewsets, permissions
from apps.notifications.models import Notification
from apps.notifications.serializers import NotificationSerializer

# Salt okunur: kayıtlar yalnızca sunucu tarafında (signal/cron) oluşur.
# Yazılabilir olduğunda başkasının adına Notification — ve push — üretilebiliyordu.
class NotificationViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = NotificationSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        return Notification.objects.filter(user=self.request.user).order_by('-created_at')