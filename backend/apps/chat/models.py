"""Pacer'la sohbetlerin kalıcı kopyası (v1.1).

LangGraph checkpoint'leri sohbetin "çalışan" hâlidir ve 7 gün sonra silinir; burası
kullanıcının sonradan okuyabileceği geçmiştir. Yazan yalnızca chatapi'dir (iç imzalı uç);
kullanıcı listeler, okur ve siler. Hesap silinince CASCADE ile gider; CHAT_HISTORY_RETENTION_DAYS
günden eski sohbetler her gece temizlenir (cleanup_chat_history).
"""

import uuid

from django.conf import settings
from django.db import models


class Conversation(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="conversations"
    )
    thread_id = models.CharField(max_length=100)
    title = models.CharField(max_length=120, blank=True)
    language = models.CharField(max_length=8, blank=True)
    # Bu sohbette kurulan plan (varsa)
    program = models.ForeignKey(
        "programs.Program", on_delete=models.SET_NULL, null=True, blank=True,
        related_name="conversations",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    last_message_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-last_message_at"]
        constraints = [
            models.UniqueConstraint(fields=["user", "thread_id"], name="uniq_user_thread")
        ]

    def __str__(self):
        return f"{self.title or self.thread_id} — {self.user_id}"


class ChatMessage(models.Model):
    class Role(models.TextChoices):
        USER = "user"
        COACH = "coach"
        # Kullanıcının bir forma verdiği yanıt (uygulamadaki kısa hâli)
        ANSWER = "answer"

    conversation = models.ForeignKey(
        Conversation, on_delete=models.CASCADE, related_name="messages"
    )
    role = models.CharField(max_length=10, choices=Role.choices)
    text = models.TextField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at", "id"]
