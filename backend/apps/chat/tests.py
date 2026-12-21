import datetime as dt

from django.core.management import call_command
from django.utils import timezone
from rest_framework.test import APITestCase

from apps.chat.models import Conversation
from apps.chat.views import internal_chat_signature
from apps.programs.models import Program
from apps.users.models import User


class ChatHistoryTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(username="h", email="h@x.com", password="pw123456")
        self.other = User.objects.create_user(username="o", email="o@x.com", password="pw123456")
        self.client.force_authenticate(self.user)
        self.sig = {"HTTP_X_PACEUP_INTERNAL": internal_chat_signature()}

    def record(self, messages, thread="t1", **extra):
        return self.client.post(
            "/api/chat/conversations/record/",
            {"thread_id": thread, "language": "tr", "messages": messages, **extra},
            format="json",
            **self.sig,
        )

    def test_record_requires_signature(self):
        res = self.client.post(
            "/api/chat/conversations/record/",
            {"thread_id": "t", "messages": [{"role": "user", "text": "x"}]},
            format="json",
        )
        self.assertEqual(res.status_code, 403)

    def test_record_appends_and_titles(self):
        self.assertEqual(
            self.record([{"role": "user", "text": "Yarı maraton planı"}, {"role": "coach", "text": "Harika!"}]).status_code,
            201,
        )
        self.assertEqual(self.record([{"role": "answer", "text": "10K · 8 hafta"}]).status_code, 200)
        conv = Conversation.objects.get(user=self.user, thread_id="t1")
        self.assertEqual(conv.title, "Yarı maraton planı")
        self.assertEqual(conv.messages.count(), 3)
        res = self.client.get(f"/api/chat/conversations/{conv.id}/")
        self.assertEqual([m["role"] for m in res.data["messages"]], ["user", "coach", "answer"])

    def test_list_only_own_and_delete(self):
        self.record([{"role": "user", "text": "benim"}])
        Conversation.objects.create(user=self.other, thread_id="x", title="onun")
        res = self.client.get("/api/chat/conversations/")
        items = res.data["results"] if isinstance(res.data, dict) else res.data
        self.assertEqual([c["title"] for c in items], ["benim"])
        self.assertEqual(items[0]["message_count"], 1)
        other = Conversation.objects.get(user=self.other)
        self.assertEqual(self.client.get(f"/api/chat/conversations/{other.id}/").status_code, 404)
        mine = Conversation.objects.get(user=self.user)
        self.assertEqual(self.client.delete(f"/api/chat/conversations/{mine.id}/").status_code, 204)

    def test_paginated_newest_first(self):
        for i in range(35):
            self.record([{"role": "user", "text": f"s{i}"}], thread=f"p{i}")
        first = self.client.get("/api/chat/conversations/").data
        self.assertEqual(first["count"], 35)
        self.assertEqual(len(first["results"]), 30)
        self.assertEqual(first["results"][0]["title"], "s34")
        self.assertIsNotNone(first["next"])
        second = self.client.get("/api/chat/conversations/?page=2").data
        self.assertEqual(len(second["results"]), 5)
        self.assertIsNone(second["next"])

    def test_filter_by_thread(self):
        self.record([{"role": "user", "text": "a"}], thread="t-a")
        self.record([{"role": "user", "text": "b"}], thread="t-b")
        res = self.client.get("/api/chat/conversations/?thread_id=t-b")
        items = res.data["results"] if isinstance(res.data, dict) else res.data
        self.assertEqual([c["thread_id"] for c in items], ["t-b"])

    def test_plan_link(self):
        start = timezone.localdate()
        plan = Program.objects.create(
            user=self.user, title="P", goal="10K", start_date=start, end_date=start,
            duration_weeks=1, status="active",
        )
        self.record([{"role": "coach", "text": "Planın hazır"}], plan_created=True)
        self.assertEqual(Conversation.objects.get(user=self.user).program_id, plan.id)

    def test_cleanup_old(self):
        self.record([{"role": "user", "text": "eski"}])
        Conversation.objects.update(last_message_at=timezone.now() - dt.timedelta(days=200))
        self.record([{"role": "user", "text": "yeni"}], thread="t2")
        call_command("cleanup_chat_history")
        self.assertEqual(list(Conversation.objects.values_list("thread_id", flat=True)), ["t2"])
