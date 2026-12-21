"""CHAT_HISTORY_RETENTION_DAYS günden uzun süredir yazılmayan sohbetleri siler (her gece)."""

from datetime import timedelta

from django.conf import settings
from django.core.management.base import BaseCommand
from django.utils import timezone

from apps.chat.models import Conversation


class Command(BaseCommand):
    help = "Saklama süresini aşan Pacer sohbetlerini siler"

    def handle(self, *args, **options):
        days = getattr(settings, "CHAT_HISTORY_RETENTION_DAYS", 180)
        cutoff = timezone.now() - timedelta(days=days)
        deleted, _ = Conversation.objects.filter(last_message_at__lt=cutoff).delete()
        self.stdout.write(f"{deleted} kayıt silindi ({days} günden eski sohbetler)")
