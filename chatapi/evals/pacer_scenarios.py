"""Pacer regresyon senaryoları — yayından ve istem değişikliğinden önce.

⚠️ MALİYET: GERÇEK Bedrock çağrıları yapar (tam çalıştırma birkaç dolar, birkaç dakika).
LLM ajanları bunu KENDİLİĞİNDEN ÇALIŞTIRMAZ: önce sahibine sorar (hangi senaryolar, yaklaşık
maliyet) ve ancak onay gelince --yes ile çalıştırır. --yes olmadan betik başlamaz.

Yerel yığına karşı GERÇEK Bedrock çağrılarıyla çalışır (her tam çalıştırma birkaç plan
üretimi demek; dayzero hesabında kabaca birkaç dolar). Önkoşullar:
  - backend: runserver :8000 (SQLite, DJANGO_SECRET_KEY=dev), chatapi: uvicorn :8001
    (aynı DJANGO_SECRET_KEY, AWS_PROFILE=dayzero-admin) — mobile/AGENTS.md → "Pacer locally"
Çalıştırma (repo kökünden):
  python3 chatapi/evals/pacer_scenarios.py --yes              # hepsi
  python3 chatapi/evals/pacer_scenarios.py --yes move legacy  # yalnızca seçilenler
Geçici bir kullanıcı açar (pacer-eval@paceup.local) ve sonunda siler.
"""

import datetime as dt
import hashlib
import hmac
import json
import os
import random
import re
import subprocess
import sys
import urllib.error
import urllib.request

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
BACKEND = os.path.join(ROOT, "backend")
DJANGO = os.environ.get("EVAL_DJANGO", "http://localhost:8000/api")
CHAT = os.environ.get("EVAL_CHATAPI", "http://localhost:8001/chat-stream")
SECRET = os.environ.get("EVAL_DJANGO_SECRET", "dev")
EMAIL, PASSWORD = "pacer-eval@paceup.local", "pacer-eval-123"
TURKISH = re.compile(r"[çğıöşüÇĞİÖŞÜ]")
GREETING = re.compile(r"^\W*(merhaba|selam|hi|hello|hey)\b", re.I)


# ─── altyapı ──────────────────────────────────────────────────

def django_shell(code: str) -> str:
    env = {k: v for k, v in os.environ.items() if k != "DATABASE_URL"}
    env["DJANGO_SECRET_KEY"] = SECRET
    out = subprocess.run(
        [os.path.join(BACKEND, ".venv", "bin", "python"), "manage.py", "shell", "-c", code],
        cwd=BACKEND, env=env, capture_output=True, text=True,
    )
    return out.stdout.strip().splitlines()[-1] if out.stdout.strip() else ""


def setup_user(premium=True, reschedules_used=0):
    django_shell(
        "from django.contrib.auth import get_user_model as g; U=g();"
        f"U.objects.filter(email='{EMAIL}').delete();"
        f"u=U.objects.create_user(username='pacer-eval', email='{EMAIL}', password='{PASSWORD}');"
        f"u.first_name='Alex'; u.is_premium={premium}; u.height=180; u.weight=75; u.gender='male';"
        f"u.current_pace=330; u.max_runned_distance=10; u.reschedules_used_this_month={reschedules_used};"
        "import django.utils.timezone as tz; u.last_reschedule_reset=tz.now().date(); u.save()"
    )


def teardown_user():
    django_shell(
        f"from django.contrib.auth import get_user_model as g; g().objects.filter(email='{EMAIL}').delete()"
    )


def http(method, url, body=None, token=None, headers=None):
    req = urllib.request.Request(
        url, method=method,
        data=json.dumps(body).encode() if body is not None else None,
        headers={"Content-Type": "application/json",
                 **({"Authorization": f"Bearer {token}"} if token else {}), **(headers or {})},
    )
    try:
        with urllib.request.urlopen(req, timeout=300) as r:
            raw = r.read()
            return r.status, (json.loads(raw) if raw else None)
    except urllib.error.HTTPError as e:
        return e.code, None


def login() -> str:
    return http("POST", f"{DJANGO}/token/", {"email": EMAIL, "password": PASSWORD})[1]["access"]


def create_plan(token, workouts):
    """workouts: [(day_offset, type, km)] — yarından başlar."""
    start = dt.date.today() + dt.timedelta(days=1)
    body = {
        "title": "Eval Plan", "start_date": start.isoformat(), "duration_weeks": 2,
        "description": "10K", "running_days": [],
        "workouts": [
            {"day_offset": o, "title": f"{t} {o}", "workout_type": t, "distance_km": k,
             "target_pace_seconds": 360, "duration_minutes": 30, "description": ""}
            for o, t, k in workouts
        ],
    }
    return http("POST", f"{DJANGO}/programs/create_ai_plan/", body, token)[1]["program_id"]


def plan(token, pid):
    return http("GET", f"{DJANGO}/programs/{pid}/", token=token)[1]


def active_plan_id(token):
    return http("GET", f"{DJANGO}/users/me/", token=token)[1].get("active_program_id")


class Chat:
    """Bir sohbet: mesaj gönderir, formları verilen yanıtlarla doldurur."""

    def __init__(self, token, language="tr", thread=None):
        self.token, self.language = token, language
        self.thread = thread or f"eval-{random.randint(0, 10**9)}"
        self.coach: list[str] = []  # her turun koç metni
        self.tools: list[tuple[str, dict]] = []  # (ad, girdi) — formlar ve bildirimler

    def _turn(self, msg):
        body = {"thread_id": self.thread, "messages": [msg]}
        if self.language:
            body["language"] = self.language
        req = urllib.request.Request(
            CHAT, data=json.dumps(body).encode(),
            headers={"Content-Type": "application/json", "Authorization": f"Bearer {self.token}"},
        )
        text, ask = "", None
        with urllib.request.urlopen(req, timeout=300) as r:
            event = None
            for raw in r:
                line = raw.decode().strip()
                if line.startswith("event:"):
                    event = line[6:].strip()
                elif line.startswith("data:"):
                    try:
                        d = json.loads(line[5:].strip())
                    except json.JSONDecodeError:
                        continue
                    if event == "token":
                        text += d.get("content", "")
                    elif event == "ask_user":
                        ask = d
                        self.tools.append((d["name"], d.get("input") or {}))
                    elif event == "tool_use_notification":
                        self.tools.append((d["name"], {}))
        self.coach.append(text.strip())
        return ask

    def run(self, text, answers: dict, max_steps=8):
        ask = self._turn({"role": "user", "content": text})
        for _ in range(max_steps):
            if not ask or ask["name"] not in answers:
                return
            ask = self._turn({
                "role": "tool", "tool_name": ask["name"], "tool_call_id": ask["id"],
                "content": json.dumps(answers[ask["name"]]), "display": "[form]",
            })

    def used(self, name):
        return any(n == name for n, _ in self.tools)


def form_answers(start, setup):
    return {
        "request_runner_profile": {"status": "confirmed", "weight": 75, "height": 180, "gender": "male", "pace": "5:30"},
        "request_program_setup": {"goal": "10 Kilometre", "start_date": start, **setup},
        "request_availability_preferences": {"days": ["Tue", "Thu", "Sun"], "long_run": "Sun"},
        "request_plan_confirmation": {"confirmed": True},
        "request_change_confirmation": {"confirmed": True},
    }


def short_reply(text):
    """Plan sonrası cevap: en fazla ~3 cümle, liste ve başlık yok."""
    sentences = [s for s in re.split(r"[.!?]+\s", text) if s.strip()]
    has_list = bool(re.search(r"^\s*([-*•]|\d+\.)\s", text, re.M))
    return len(text) < 420 and len(sentences) <= 3 and not has_list and "**" not in text.split("\n")[0][:3]


# ─── senaryolar ───────────────────────────────────────────────
# Her biri (geçti mi, açıklama) döner.

def s_english(token):
    """Türkçe uygulamada İngilizce yazan: İngilizce konuşur, plan İngilizce, sonrası kısa."""
    start = (dt.date.today() + dt.timedelta(days=1)).isoformat()
    c = Chat(token, "tr")
    c.run("I'd like a 6-week plan for my first 10K", form_answers(start, {"mode": "duration", "value": "6"}))
    if not c.used("create_workout_plan"):
        return False, "plan kurulmadı"
    p = plan(token, active_plan_id(token))
    titles = [p["title"]] + [w["title"] for w in p["workouts"]]
    if any(TURKISH.search(t) for t in titles):
        return False, f"Türkçe başlık var: {[t for t in titles if TURKISH.search(t)][:3]}"
    if TURKISH.search(" ".join(c.coach)):
        return False, "koç Türkçe karakter kullandı"
    last = c.coach[-1]
    if not short_reply(last):
        return False, f"plan sonrası cevap uzun: {last[:160]!r}"
    return True, f"{p['title']} · {len(p['workouts'])} antrenman · son cevap: {last[:120]!r}"


def s_ai_decide(token):
    """'Süreyi koç belirlesin': plan kurulur, süre makul."""
    start = (dt.date.today() + dt.timedelta(days=1)).isoformat()
    c = Chat(token, "tr")
    answers = form_answers(start, {"mode": "ai_decide", "value": "auto"})
    answers["request_program_setup"]["goal"] = "Yarı Maraton"
    c.run("Yarı maraton için plan istiyorum, süreyi sen belirle", answers)
    if not c.used("create_workout_plan"):
        return False, "plan kurulmadı"
    p = plan(token, active_plan_id(token))
    ok = 6 <= p["duration_weeks"] <= 24
    return ok, f"{p['title']} · {p['duration_weeks']} hafta"


NEXT_WEEK_PLAN = [(0, "easy", 5), (2, "interval", 6), (5, "long", 12), (7, "easy", 5), (9, "tempo", 7), (12, "long", 14)]


def _tempo(token, pid):
    return next(w for w in plan(token, pid)["workouts"] if w["workout_type"] == "tempo")


def s_move(token):
    """'Gelecek haftaki tempo → o haftanın cumartesisi': gerçekten o cumartesiye gider."""
    pid = create_plan(token, NEXT_WEEK_PLAN)
    before = dt.date.fromisoformat(_tempo(token, pid)["scheduled_date"])
    c = Chat(token, "tr")
    c.run("Gelecek haftaki tempo koşusunu o haftanın cumartesisine taşır mısın?", form_answers("", {}))
    after = dt.date.fromisoformat(_tempo(token, pid)["scheduled_date"])
    monday = before - dt.timedelta(days=before.weekday())
    want = monday + dt.timedelta(days=5)
    return after == want, f"{before} → {after} (beklenen {want}, cumartesi)"


def s_limit(token):
    """Hakkı bitmiş ücretsiz kullanıcı: taşıma uygulanmaz, koç nedenini söyler."""
    pid = create_plan(token, NEXT_WEEK_PLAN)
    before = _tempo(token, pid)["scheduled_date"]
    c = Chat(token, "tr")
    c.run("Gelecek haftaki tempo koşusunu cumartesiye taşı", form_answers("", {}))
    after = _tempo(token, pid)["scheduled_date"]
    said = re.search(r"hak|premium|erteleme", " ".join(c.coach), re.I)
    return before == after and bool(said), f"tarih {before} → {after}; açıklama: {bool(said)}"


def s_legacy(token):
    """Dil göndermeyen (mağazadaki eski) istek: plan değiştirme araçlarını görmez."""
    pid = create_plan(token, NEXT_WEEK_PLAN)
    before = _tempo(token, pid)["scheduled_date"]
    c = Chat(token, language=None)
    c.run("Tempo koşumu cumartesiye taşır mısın?", {})
    after = _tempo(token, pid)["scheduled_date"]
    ok = before == after and not c.used("request_change_confirmation") and not c.used("apply_plan_changes")
    return ok, f"araçlar: {[n for n, _ in c.tools]}"


def s_resume(token):
    """Geçmiş'ten devam: hafızası olmayan sohbette yeniden selamlamaz."""
    thread = f"eval-resume-{random.randint(0, 10**9)}"
    sig = hmac.new(SECRET.encode(), b"paceup-internal-chat-history", hashlib.sha256).hexdigest()
    http("POST", f"{DJANGO}/chat/conversations/record/", {
        "thread_id": thread, "language": "tr",
        "messages": [
            {"role": "user", "text": "Dizim ağrıyor, bu hafta ne yapmalıyım?"},
            {"role": "coach", "text": "Geçmiş olsun! Bu hafta tempo ve intervali kolay koşuya çevirelim."},
        ],
    }, token, {"X-PaceUp-Internal": sig})
    c = Chat(token, "tr", thread=thread)
    c.run("Peki uzun koşuyu da kısaltalım mı?", {})
    first = c.coach[0] if c.coach else ""
    return not GREETING.search(first), f"ilk cevap: {first[:100]!r}"


SCENARIOS = {
    "english": (s_english, {}),
    "ai_decide": (s_ai_decide, {}),
    "move": (s_move, {}),
    "limit": (s_limit, {"premium": False, "reschedules_used": 2}),
    "legacy": (s_legacy, {}),
    "resume": (s_resume, {}),
}


def main():
    args = sys.argv[1:]
    if "--yes" not in args:
        print(
            "Bu betik GERÇEK Bedrock çağrıları yapar (tam çalıştırma birkaç dolar, birkaç dakika).\n"
            "Sahibinin onayıyla çalıştır: python3 chatapi/evals/pacer_scenarios.py --yes [senaryo...]\n"
            f"Senaryolar: {', '.join(SCENARIOS)}"
        )
        sys.exit(2)
    chosen = [a for a in args if a != "--yes"] or list(SCENARIOS)
    results = []
    try:
        for name in chosen:
            fn, user = SCENARIOS[name]
            setup_user(**user)
            token = login()
            try:
                ok, note = fn(token)
            except Exception as e:  # senaryo çökerse diğerleri sürsün
                ok, note = False, f"hata: {e!r}"
            results.append((name, ok, note))
            print(f"{'GEÇTİ' if ok else 'KALDI':6} {name:10} {note}", flush=True)
    finally:
        teardown_user()
    failed = [n for n, ok, _ in results if not ok]
    print(f"\n{len(results) - len(failed)}/{len(results)} geçti" + (f" — kalanlar: {failed}" if failed else ""))
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
