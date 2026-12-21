import asyncio
import datetime
import json
import logging
import os
import time
from typing import Any, Dict, Optional

import httpx
import jwt
from dotenv import load_dotenv
from langchain_core.runnables import RunnableConfig
from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver
from psycopg.rows import dict_row
from psycopg_pool import AsyncConnectionPool

logger = logging.getLogger(__name__)

# In prod (ECS) env vars are injected by the task definition — no .env file.
# In dev the developer has a local .env. override=False ensures real env vars
# always win over file contents, which matters on ECS if a stray .env gets baked
# into the image.
load_dotenv(".env", override=False)


def get_db_uri() -> str:
    db_uri = os.getenv("DB_URI") or os.getenv("DATABASE_URL")
    if not db_uri:
        raise RuntimeError(
            "DB_URI or DATABASE_URL environment variable is required"
        )
    return db_uri


# Aiven Developer planının connection limiti 15 ve bu instance Django + QuitQOS
# ile paylaşılıyor. Eskiden her /chat-stream isteği from_conn_string ile YENİ bir
# bağlantı açıyordu; slotlar dolunca istek "remaining connection slots are
# reserved for roles with the SUPERUSER attribute" ile ölüyor, mobilde spinner
# dönüp boş mesaj kalıyordu. Artık uygulama ömrü boyunca sabit, küçük bir havuz
# kullanıyoruz — chatapi'nin slot ayak izi öngörülebilir ve sınırlı.
# DİKKAT: uvicorn --workers 2 ile çalışıyoruz, yani bu havuz process BAŞINA
# kurulur. Gerçek tavan = workers * max_size. 15 slotluk bütçede 2*2=4 slot
# chatapi'ye ayrılmış oluyor (Django ~3, QuitQOS ~3, Aiven rezervi ~3).
DB_POOL_MAX_SIZE = int(os.getenv("DB_POOL_MAX_SIZE", "2"))
DB_POOL_MIN_SIZE = int(os.getenv("DB_POOL_MIN_SIZE", "1"))

_pool: Optional[AsyncConnectionPool] = None
_checkpointer: Optional[AsyncPostgresSaver] = None


async def init_checkpointer() -> AsyncPostgresSaver:
    """Havuzu ve checkpointer'ı bir kez kurar (FastAPI startup'ta çağrılır).

    setup() burada tek sefer çalışır — eskiden her istekte çalışıyordu ve
    gereksiz DDL + gecikme üretiyordu.
    """
    global _pool, _checkpointer
    if _checkpointer is not None:
        return _checkpointer

    _pool = AsyncConnectionPool(
        conninfo=get_db_uri(),
        min_size=DB_POOL_MIN_SIZE,
        max_size=DB_POOL_MAX_SIZE,
        timeout=float(os.getenv("DB_POOL_TIMEOUT", "20")),
        max_idle=float(os.getenv("DB_POOL_MAX_IDLE", "300")),
        # LangGraph'ın from_conn_string'iyle birebir aynı bağlantı ayarları —
        # row_factory=dict_row şart, aksi halde checkpoint okumaları tuple döner.
        kwargs={
            "autocommit": True,
            "prepare_threshold": 0,
            "row_factory": dict_row,
        },
        open=False,
    )
    await _pool.open(wait=True, timeout=30)

    _checkpointer = AsyncPostgresSaver(_pool)
    await _checkpointer.setup()
    logger.info(
        "Checkpointer ready (pool min=%d max=%d)",
        DB_POOL_MIN_SIZE,
        DB_POOL_MAX_SIZE,
    )
    return _checkpointer


async def close_checkpointer() -> None:
    global _pool, _checkpointer
    _checkpointer = None
    if _pool is not None:
        await _pool.close()
        _pool = None


class AuthTokens:
    """İsteğin JWT'leri. config["configurable"] içinde string olarak DEĞİL bu
    nesneyle taşınır: LangGraph configurable'daki her str/int değeri checkpoint
    metadata'sına (Postgres JSONB) yazıyor — token'lar düz metin olarak
    `checkpoints` tablosunda kalıyordu. Nesneler metadata'ya yazılmaz.
    Mutable: yenilenen access token aynı istekteki sonraki çağrılara geçer."""

    __slots__ = ("access", "refresh")

    def __init__(self, access: Optional[str], refresh: Optional[str]):
        self.access = access
        self.refresh = refresh

    def __repr__(self) -> str:  # log'lara token sızmasın
        return "AuthTokens(<redacted>)"


class RequestCache:
    """Bir /chat-stream isteği boyunca tekrar çekilmesi gereksiz veriler (kota kontrolünde
    alınan /users/me). AuthTokens gibi nesne olarak taşınır: checkpoint'e yazılmaz."""

    __slots__ = ("me",)

    def __init__(self, me: Optional[dict] = None):
        self.me = me

    def __repr__(self) -> str:
        return "RequestCache(<redacted>)"


async def get_me(config: RunnableConfig) -> dict:
    cache = (config.get("configurable") or {}).get("request_cache")
    if isinstance(cache, RequestCache) and cache.me and "error" not in cache.me:
        return cache.me
    return await call_api("GET", "/users/me/", config)


BACKEND_URL = os.getenv("BACKEND_URL", "http://localhost:8000/api").rstrip("/")
TOKEN_REFRESH_URL = f"{BACKEND_URL}/token/refresh/"
HTTP_TIMEOUT = float(os.getenv("BACKEND_HTTP_TIMEOUT", "30"))

_http_client: Optional[httpx.AsyncClient] = None


def get_http_client() -> httpx.AsyncClient:
    global _http_client
    if _http_client is None or _http_client.is_closed:
        _http_client = httpx.AsyncClient(
            timeout=HTTP_TIMEOUT,
            limits=httpx.Limits(
                max_connections=100,
                max_keepalive_connections=20,
            ),
        )
    return _http_client


async def close_http_client() -> None:
    global _http_client
    if _http_client is not None and not _http_client.is_closed:
        await _http_client.aclose()
        _http_client = None


def check_token_expiration(token: str, buffer_seconds: int = 60) -> bool:
    try:
        if not token:
            return True
        decoded = jwt.decode(token, options={"verify_signature": False})
        exp_timestamp = decoded.get("exp")
        if not exp_timestamp:
            return True
        return time.time() + buffer_seconds > exp_timestamp
    except Exception:
        return True


async def refresh_access_token(refresh_token: str) -> str:
    if not refresh_token:
        raise ValueError("Refresh token missing")

    client = get_http_client()
    try:
        response = await client.post(
            TOKEN_REFRESH_URL,
            json={"refresh": refresh_token},
        )
    except httpx.HTTPError as e:
        raise RuntimeError(f"Token refresh transport error: {e}") from e

    if response.status_code != 200:
        raise RuntimeError(
            f"Token refresh failed ({response.status_code}): {response.text}"
        )

    return response.json().get("access")


async def call_api(
    method: str,
    endpoint: str,
    config: RunnableConfig,
    data: Optional[Dict] = None,
    params: Optional[Dict] = None,
    headers: Optional[Dict[str, str]] = None,
) -> Dict[str, Any]:
    configuration = config.get("configurable", {})
    auth: Optional[AuthTokens] = configuration.get("auth")
    access_token = auth.access if auth else None
    refresh_token = auth.refresh if auth else None

    if not access_token and not refresh_token:
        return {"error": "Authentication Error: no token"}

    url = f"{BACKEND_URL}{endpoint}"

    if check_token_expiration(access_token):
        if refresh_token:
            try:
                logger.info("Proactively refreshing token for %s", endpoint)
                access_token = await refresh_access_token(refresh_token)
                # Yenilenen token'ı config'e geri yaz — aynı SSE oturumundaki
                # sonraki call_api çağrıları tekrar refresh etmesin.
                auth.access = access_token
            except Exception as e:
                return {"error": f"Session refresh failed: {e}"}
        else:
            return {"error": "Access token expired and no refresh token"}

    headers = {
        **(headers or {}),
        "Authorization": f"Bearer {access_token}",
        "Content-Type": "application/json",
    }

    client = get_http_client()

    try:
        response = await client.request(
            method, url, headers=headers, json=data, params=params
        )

        if response.status_code == 401 and refresh_token:
            logger.warning("401 from %s, refreshing and retrying", endpoint)
            try:
                new_access_token = await refresh_access_token(refresh_token)
            except Exception:
                return {"error": "Session expired"}
            auth.access = new_access_token
            headers["Authorization"] = f"Bearer {new_access_token}"
            response = await client.request(
                method, url, headers=headers, json=data, params=params
            )

        if not response.is_success:
            try:
                return {"error": f"API error: {response.json()}"}
            except Exception:
                return {
                    "error": f"API error ({response.status_code}): {response.text}"
                }

        return response.json()

    except httpx.HTTPError as e:
        logger.error("HTTP error calling %s: %s", endpoint, e)
        return {"error": f"Connection error: {e}"}


def internal_usage_signature() -> str:
    """chatapi → Django kullanım kaydı imzası. İki serviste de bulunan
    DJANGO_SECRET_KEY'den türetilir (Django: users.views.internal_usage_signature);
    istemci bilemez, bu yüzden kotayı yalnızca sunucu artırabilir."""
    import hashlib
    import hmac

    secret = os.environ["DJANGO_SECRET_KEY"].encode()
    return hmac.new(secret, b"paceup-internal-token-usage", hashlib.sha256).hexdigest()


async def record_token_usage(config: RunnableConfig, tokens_used: int) -> None:
    if tokens_used <= 0:
        return
    result = await call_api(
        "POST",
        "/users/record_token_usage/",
        config,
        data={"tokens_used": tokens_used},
        headers={"X-PaceUp-Internal": internal_usage_signature()},
    )
    if "error" in result:
        logger.error("Token usage could not be recorded (%d tokens): %s", tokens_used, result)


def internal_chat_signature() -> str:
    """chatapi → Django sohbet geçmişi kaydı imzası (Django: chat.views.internal_chat_signature)."""
    import hashlib
    import hmac

    secret = os.environ["DJANGO_SECRET_KEY"].encode()
    return hmac.new(secret, b"paceup-internal-chat-history", hashlib.sha256).hexdigest()


async def record_chat_history(
    config: RunnableConfig,
    thread_id: str,
    language: Optional[str],
    messages: list,
    plan_created: bool = False,
) -> None:
    """Bir turu kullanıcının sohbet geçmişine yazar (yalnızca v1.1; bkz. main.py)."""
    messages = [m for m in messages if (m.get("text") or "").strip()]
    if not messages:
        return
    result = await call_api(
        "POST",
        "/chat/conversations/record/",
        config,
        data={
            "thread_id": thread_id,
            "language": language or "",
            "messages": messages,
            "plan_created": plan_created,
        },
        headers={"X-PaceUp-Internal": internal_chat_signature()},
    )
    if "error" in result:
        logger.error("Chat history could not be recorded: %s", result.get("error"))


PRIOR_MESSAGES = 30
PRIOR_MESSAGE_CHARS = 600


async def load_prior_conversation(config: RunnableConfig, thread_id: str) -> Optional[str]:
    """Hafızası (checkpoint) silinmiş bir sohbete devam ediliyorsa, kullanıcının Geçmiş'teki
    kopyasından son mesajları özet olarak döndürür; yoksa None."""
    listing = await call_api("GET", "/chat/conversations/", config, params={"thread_id": thread_id})
    items = listing if isinstance(listing, list) else listing.get("results", [])
    if not items:
        return None
    detail = await call_api("GET", f"/chat/conversations/{items[0]['id']}/", config)
    messages = detail.get("messages") or []
    if not messages:
        return None
    label = {"user": "KULLANICI", "coach": "KOÇ", "answer": "FORM CEVABI"}
    lines = []
    for m in messages[-PRIOR_MESSAGES:]:
        text = (m.get("text") or "").strip()
        if len(text) > PRIOR_MESSAGE_CHARS:
            text = text[:PRIOR_MESSAGE_CHARS] + "…"
        lines.append(f"[{label.get(m.get('role'), '?')}]: {text}")
    return (
        "Kullanıcı daha önceki bir sohbetine geri döndü ve kaldığı yerden devam ediyor. "
        "Önceki konuşmanın son kısmı (aynı dilde ve bağlamda devam et; tekrar selamlama):\n"
        + "\n".join(lines)
    )


async def fetch_user_context_data(config: RunnableConfig) -> dict:
    # Üç Django çağrısı aynı anda (eskiden sırayla, her ajan adımında)
    user_data, stats_data, program_data = await asyncio.gather(
        get_me(config),
        call_api("GET", "/stats/summary/", config),
        call_api("GET", "/stats/program/", config),
    )
    if "error" in user_data:
        return {"error": "Could not fetch user data", "details": user_data}

    now = datetime.datetime.now()
    remaining_reschedules = user_data.get("remaining_reschedules", 0)
    is_premium = user_data.get("is_premium", False)

    context = {
        "meta": {
            "current_date": now.strftime("%Y-%m-%d"),
            "tomorrow_date": (now + datetime.timedelta(days=1)).strftime(
                "%Y-%m-%d"
            ),
            "current_day": now.strftime("%A"),
        },
        "user_profile": {
            "name": user_data.get("first_name") or user_data.get("email"),
            "weight": user_data.get("weight"),
            "current_pace_seconds": user_data.get("current_pace", 480),
            "is_premium": is_premium,
            "remaining_reschedules": remaining_reschedules,
        },
        "stats": {
            "total_distance_km": stats_data.get("total_distance"),
            "weekly_progress": f"{stats_data.get('weekly_progress', 0)}/{stats_data.get('weekly_goal', 0)}",
            "current_streak": stats_data.get("current_streak"),
        },
        "active_program": None,
    }

    if program_data.get("has_active_program"):
        prog_info = {
            "title": program_data.get("title"),
            "week": f"{program_data.get('current_week')}/{program_data.get('total_weeks')}",
            "status": "Active",
        }
        if program_data.get("next_workout"):
            nw = program_data["next_workout"]
            prog_info["next_workout"] = {
                "day": nw.get("day_name"),
                "date": nw.get("date"),
                "type": nw.get("type"),
                "title": nw.get("title"),
            }
        context["active_program"] = prog_info

    return context


async def fetch_user_info_for_program_creation(config: RunnableConfig) -> dict:
    logger.info("Fetching user data for program creation")

    user_res, stats_res = await asyncio.gather(
        get_me(config), call_api("GET", "/stats/summary/", config)
    )
    if "error" in user_res:
        logger.error("User fetch failed: %s", user_res)
        return {"error": "User data fetch failed"}

    profile = {
        "name": user_res.get("first_name") or user_res.get("email", "Runner"),
        "weight": user_res.get("weight", "Unknown"),
        "height": user_res.get("height", "Unknown"),
        "gender": user_res.get("gender", "Unknown"),
        "current_pace": user_res.get("current_pace", 480),
        "max_distance": user_res.get("max_runned_distance", 0.0),
    }

    history = {
        "total_workouts": stats_res.get("total_workouts", 0),
        "total_distance": stats_res.get("total_distance", 0.0),
        "current_streak": stats_res.get("current_streak", 0),
    }

    logger.info(
        "User data ready gender=%s height=%s max_distance=%s",
        profile["gender"],
        profile["height"],
        profile["max_distance"],
    )
    return {"user_profile": profile, "history": history}


def format_tool_response(tool_name: str, content_raw) -> str:
    try:
        data = (
            json.loads(content_raw) if isinstance(content_raw, str) else content_raw
        )
    except (json.JSONDecodeError, TypeError):
        return str(content_raw)

    if not isinstance(data, dict):
        return str(data)

    name = (tool_name or "").lower().strip()

    if name == "request_runner_profile":
        status = data.get("status", "confirmed")
        parts = [
            f"Kullanıcı profil bilgilerini "
            f"{'onayladı' if status == 'confirmed' else 'güncelledi'}:"
        ]
        if data.get("weight"):
            parts.append(f"- Kilo: {data['weight']} kg")
        if data.get("height"):
            parts.append(f"- Boy: {data['height']} cm")
        if data.get("gender"):
            parts.append(f"- Cinsiyet: {data['gender']}")
        if data.get("pace"):
            parts.append(f"- Pace: {data['pace']} dk/km")
        if data.get("is_beginner"):
            parts.append("- Seviye: Yeni başlayan")
        return "\n".join(parts)

    if name == "request_program_setup":
        parts = ["Kullanıcı program bilgilerini belirledi:"]
        if data.get("goal"):
            parts.append(f"- Hedef: {data['goal']}")
        mode, value = data.get("mode"), data.get("value")
        if mode == "ai_decide":
            parts.append("- Süre: kullanıcı süreyi koçun belirlemesini istedi")
        elif mode == "race_date" and value:
            parts.append(
                f"- Bitiş (yarış) tarihi: {value} — hafta sayısını başlangıçtan bu tarihe göre hesapla"
            )
        elif value:
            parts.append(f"- Süre: {value} hafta")
        if data.get("start_date"):
            parts.append(f"- Başlangıç: {data['start_date']}")
        return "\n".join(parts)

    if name == "request_availability_preferences":
        parts = ["Kullanıcı müsaitlik bilgilerini belirledi:"]
        if data.get("days"):
            parts.append(f"- Koşu günleri: {', '.join(data['days'])}")
        if data.get("long_run"):
            parts.append(f"- Uzun koşu günü: {data['long_run']}")
        return "\n".join(parts)

    if name == "request_change_confirmation":
        if data.get("confirmed"):
            return "Kullanıcı plan değişikliğini ONAYLADI. Şimdi apply_plan_changes'ı çağır."
        feedback = data.get("feedback", "")
        if feedback:
            return f"Kullanıcı değişikliği onaylamadı. İsteği: {feedback}"
        return "Kullanıcı değişiklikten VAZGEÇTİ; planı değiştirme."

    if name == "request_plan_confirmation":
        confirmed = data.get("confirmed")
        if confirmed:
            return "Kullanıcı programın oluşturulmasını ONAYLADI."
        feedback = data.get("feedback", "")
        if feedback:
            return f"Kullanıcı programı onaylamadı. Geri bildirim: {feedback}"
        return "Kullanıcı programın oluşturulmasını REDDETTİ."

    return json.dumps(data, ensure_ascii=False)


def preferences_from_tool(data) -> dict:
    """Form yanıtının ham hâlinden plan tercihleri (format_tool_response'tan ÖNCE okunur;
    biçimlenmiş metinden geri çıkarılamıyordu ve "süreyi koç belirlesin" notu hiç çalışmıyordu)."""
    if not isinstance(data, dict):
        return {}
    keys = {
        "days": "selected_days",
        "long_run": "long_run_day",
        "goal": "goal",
        "mode": "program_mode",
        "value": "program_value",
        "start_date": "start_date",
    }
    return {dst: data[src] for src, dst in keys.items() if src in data}
