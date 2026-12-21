# PaceUp graph API — LangGraph plan-generation service (chatbot).
import asyncio
import json
import logging
import os
from contextlib import asynccontextmanager
from typing import Any, List

import jwt
import uvicorn
from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from langchain_core.messages import HumanMessage, ToolMessage
from pydantic import BaseModel
from sse_starlette.sse import EventSourceResponse

from agent.agent import build_workflow
from agent.utils.prompts import normalize_language
from agent.utils.helper_functions import (
    AuthTokens,
    RequestCache,
    preferences_from_tool,
    call_api,
    close_checkpointer,
    close_http_client,
    format_tool_response,
    load_prior_conversation,
    record_chat_history,
    init_checkpointer,
    record_token_usage,
)

logging.basicConfig(
    level=os.getenv("LOG_LEVEL", "INFO").upper(),
    format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
)
logger = logging.getLogger("paceup.chat")

DJANGO_SECRET_KEY = os.environ.get("DJANGO_SECRET_KEY")
if not DJANGO_SECRET_KEY:
    raise RuntimeError("DJANGO_SECRET_KEY environment variable is required")

ALLOWED_ORIGINS = [
    o.strip()
    for o in os.getenv("ALLOWED_ORIGINS", "").split(",")
    if o.strip()
] or ["*"]

security = HTTPBearer()

ALLOWED_UI_TOOLS = {
    "request_runner_profile",
    "request_program_setup",
    "request_availability_preferences",
    "request_plan_confirmation",
    "request_change_confirmation",
}

NOTIFIABLE_BACKEND_TOOLS = {"create_workout_plan", "apply_plan_changes"}

MAX_MESSAGE_CHARS = int(os.getenv("MAX_MESSAGE_CHARS", "4000"))

# Kullanıcı başına istek sınırı (premium dahil — her istek Bedrock maliyeti).
# Süreç içi: uvicorn worker başına tutulur, 2 worker ile gerçek tavan ~2x.
CHAT_RATE_LIMIT = int(os.getenv("CHAT_RATE_LIMIT_PER_MIN", "20"))
_recent_requests: dict = {}


def rate_limited(user_id: str) -> bool:
    import time

    now = time.monotonic()
    window = [t for t in _recent_requests.get(user_id, ()) if now - t < 60]
    if len(window) >= CHAT_RATE_LIMIT:
        _recent_requests[user_id] = window
        return True
    window.append(now)
    _recent_requests[user_id] = window
    if len(_recent_requests) > 10_000:  # bellek sınırı: eski kullanıcıları at
        for uid in [u for u, ts in _recent_requests.items() if not ts or now - ts[-1] >= 60]:
            _recent_requests.pop(uid, None)
    return False

# Stream bitince kullanım kaydı arka planda yazılır; generator iptal edilse de
# (istemci koptu) görev tamamlansın diye referans burada tutulur.
_background_tasks: set = set()


def _spawn(coro) -> None:
    task = asyncio.create_task(coro)
    _background_tasks.add(task)
    task.add_done_callback(_background_tasks.discard)


async def verify_token(
    credentials: HTTPAuthorizationCredentials = Depends(security),
):
    try:
        payload = jwt.decode(
            credentials.credentials,
            DJANGO_SECRET_KEY,
            algorithms=["HS256"],
        )
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Token expired")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="Invalid token")

    # Refresh token'lar da aynı anahtarla imzalı; 180 günlük bir refresh token
    # bearer olarak kabul edilmesin.
    if payload.get("token_type") != "access":
        raise HTTPException(status_code=401, detail="Invalid token type")

    user_id = payload.get("user_id")
    if not user_id:
        raise HTTPException(status_code=401, detail="Invalid token payload")

    return {"user_id": user_id, "token": credentials.credentials}


class StreamChatInput(BaseModel):
    thread_id: str
    messages: List[dict]
    refresh_token: str | None = None
    # v1.1 uygulamasının dili ("tr" / "en"). Mağazadaki eski sürüm göndermez:
    # o zaman koç bugünkü gibi Türkçe konuşur ve adı "Spark" kalır.
    language: str | None = None


# Derlenmiş graph — startup'ta bir kez kurulur. Eskiden her istekte
# build_workflow() + compile() çalışıyordu; hem gereksiz iş hem de her seferinde
# yeni DB bağlantısı demekti.
_graph = None


def get_graph():
    if _graph is None:
        raise RuntimeError("Graph not initialized")
    return _graph


@asynccontextmanager
async def lifespan(app: FastAPI):
    global _graph
    checkpointer = await init_checkpointer()
    _graph = build_workflow().compile(
        checkpointer=checkpointer,
        interrupt_before=["ui_tools"],
    )
    logger.info("Graph compiled and ready")
    try:
        yield
    finally:
        # Bekleyen kullanım kayıtları HTTP istemcisi kapanmadan bitsin
        if _background_tasks:
            await asyncio.gather(*_background_tasks, return_exceptions=True)
        await close_checkpointer()
        await close_http_client()


app = FastAPI(title="PaceUp Graph API", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)


@app.get("/health")
async def health():
    return {"status": "ok"}


def extract_text_content(content: Any) -> str:
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        return "".join(
            c.get("text", "")
            for c in content
            if isinstance(c, dict) and c.get("type") == "text"
        )
    return str(content)


def extract_tool_calls_safe(output: Any) -> List[dict]:
    """astream_events v2: on_chat_model_end çıktısı bir AIMessage."""
    return list(getattr(output, "tool_calls", None) or [])


def extract_usage_metadata(output: Any) -> dict | None:
    return getattr(output, "usage_metadata", None) or None


def normalize_usage(usage_metadata: Any) -> dict:
    if isinstance(usage_metadata, dict):
        input_tokens = usage_metadata.get("input_tokens", 0) or 0
        output_tokens = usage_metadata.get("output_tokens", 0) or 0
        total_tokens = usage_metadata.get("total_tokens", 0) or (
            input_tokens + output_tokens
        )
    else:
        input_tokens = getattr(usage_metadata, "input_tokens", 0) or 0
        output_tokens = getattr(usage_metadata, "output_tokens", 0) or 0
        total_tokens = getattr(usage_metadata, "total_tokens", 0) or (
            input_tokens + output_tokens
        )
    return {
        "input_tokens": input_tokens,
        "output_tokens": output_tokens,
        "total_tokens": total_tokens,
    }


@app.post("/chat-stream")
async def stream_chat(
    req: Request,
    inp: StreamChatInput,
    user: dict = Depends(verify_token),
):
    config = {
        "configurable": {
            "thread_id": inp.thread_id,
            "user_id": str(user["user_id"]),
            # Nesne olarak: string olsaydı checkpoint metadata'sına yazılırdı.
            "auth": AuthTokens(user["token"], inp.refresh_token),
            "app_language": normalize_language(inp.language),
            # Kota kontrolünde alınan /users/me ajan adımlarında tekrar çekilmez
            "request_cache": RequestCache(),
        }
    }
    graph = get_graph()

    if rate_limited(str(user["user_id"])):
        raise HTTPException(status_code=429, detail="Too many requests")
    if not inp.messages:
        raise HTTPException(status_code=400, detail="messages is empty")
    last = inp.messages[-1]
    if len(extract_text_content(last.get("content", ""))) > MAX_MESSAGE_CHARS:
        raise HTTPException(status_code=413, detail="Message too long")

    # Thread sahipliği: thread_id istemciden geliyor. Checkpoint metadata'sında
    # thread'i ilk açan kullanıcının user_id'si var; başkası devam ettiremez.
    snapshot = await graph.aget_state(config)
    owner = (snapshot.metadata or {}).get("user_id")
    if owner is not None and str(owner) != str(user["user_id"]):
        logger.warning("Thread ownership mismatch: thread=%s", inp.thread_id)
        raise HTTPException(status_code=403, detail="Thread belongs to another user")

    # Ücretsiz kota sunucuda uygulanır (uygulama da kontrol ediyor, ama API'yi
    # doğrudan çağıran biri için tek engel burası).
    me = await call_api("GET", "/users/me/", config)
    if "error" in me:
        logger.error("Quota check failed: %s", me.get("error"))
        raise HTTPException(status_code=503, detail="User service unavailable")
    if not me.get("can_use_chat", False):
        raise HTTPException(status_code=402, detail="Free AI quota exhausted")
    config["configurable"]["request_cache"].me = me

    app_language = config["configurable"].get("app_language")
    # Sohbet geçmişi (yalnızca v1.1): bu turun kullanıcı tarafı ve koçun metni
    turn_in: list = []
    coach_parts: list = [""]
    plan_created = False

    async def event_generator():
        nonlocal plan_created
        tokens_used = 0

        try:
            last_msg = inp.messages[-1]
            role = last_msg.get("role", "user")
            inputs = None

            if role == "tool":
                logger.info("Tool response received: thread=%s", inp.thread_id)
                content_raw = last_msg["content"]
                tool_name = last_msg.get("tool_name", "")
                content_str = format_tool_response(tool_name, content_raw)
                display = str(last_msg.get("display") or "").strip()
                if display:
                    turn_in.append({"role": "answer", "text": display})
                try:
                    raw = (
                        json.loads(content_raw)
                        if isinstance(content_raw, str)
                        else content_raw
                    )
                except (json.JSONDecodeError, TypeError):
                    raw = None

                # Sahiplik kontrolünde okunan durum: ikinci kez yüklemeye gerek yok
                msgs = snapshot.values.get("messages", [])
                tid = last_msg.get("tool_call_id")
                answered_ids = {
                    m.tool_call_id for m in msgs if isinstance(m, ToolMessage)
                }
                if tid not in answered_ids:
                    updates: dict = {
                        "messages": [ToolMessage(content=content_str, tool_call_id=tid)]
                    }
                    # Model aynı mesajda birden fazla araç çağırdıysa yalnızca biri
                    # yanıtlanır; diğerleri cevapsız kalınca Bedrock her sonraki adımı
                    # reddediyordu. Kalanları "atlandı" olarak kapat.
                    others = [
                        tc.get("id")
                        for m in msgs
                        for tc in (getattr(m, "tool_calls", None) or [])
                        if isinstance(tc, dict)
                        and tc.get("id")
                        and tc.get("id") not in answered_ids
                        and tc.get("id") != tid
                    ]
                    if others:
                        logger.warning(
                            "Closing %d extra unanswered tool call(s): thread=%s",
                            len(others),
                            inp.thread_id,
                        )
                        updates["messages"] += [
                            ToolMessage(
                                content="Bu adım atlandı; gerekirse tekrar iste.",
                                tool_call_id=tc_id,
                            )
                            for tc_id in others
                        ]
                    prefs = preferences_from_tool(raw)
                    if prefs:
                        updates["user_preferences"] = {
                            **(snapshot.values.get("user_preferences") or {}),
                            **prefs,
                        }
                    await graph.aupdate_state(config, updates, as_node="ui_tools")
                inputs = None
            else:
                logger.info("User message received: thread=%s", inp.thread_id)

                # Kullanıcı, açık bir UI tool widget'ını doldurmadan düz
                # mesaj gönderdiyse state'te cevapsız tool_use kalır.
                # Anthropic her tool_use'un hemen ardından tool_result
                # bekler — aksi halde ValidationException. Cevapsız tool
                # çağrılarına "iptal edildi" ToolMessage'ı ekleyip history'yi
                # tutarlı hale getiriyoruz.
                state_msgs = snapshot.values.get("messages", [])
                answered_ids = {
                    m.tool_call_id
                    for m in state_msgs
                    if isinstance(m, ToolMessage)
                }
                pending_tool_calls = []
                for m in state_msgs:
                    for tc in getattr(m, "tool_calls", None) or []:
                        tc_id = tc.get("id") if isinstance(tc, dict) else None
                        if tc_id and tc_id not in answered_ids:
                            pending_tool_calls.append(tc_id)

                if pending_tool_calls:
                    logger.warning(
                        "Cancelling %d unanswered tool call(s) before user "
                        "message: thread=%s ids=%s",
                        len(pending_tool_calls),
                        inp.thread_id,
                        pending_tool_calls,
                    )
                    cancel_msgs = [
                        ToolMessage(
                            content="Kullanıcı bu adımı atladı ve sohbete "
                            "düz mesajla devam etti.",
                            tool_call_id=tc_id,
                        )
                        for tc_id in pending_tool_calls
                    ]
                    await graph.aupdate_state(
                        config,
                        {"messages": cancel_msgs},
                        as_node="ui_tools",
                    )

                user_text = extract_text_content(last_msg["content"])
                turn_in.append({"role": "user", "text": user_text})
                inputs = {"messages": [HumanMessage(content=user_text)]}
                # Geçmiş'ten devam: hafızası silinmiş (7 gün) bir sohbetin ilk mesajında
                # önceki konuşma özet olarak verilir. Yeni sohbette Geçmiş'te kayıt yoktur.
                if app_language and not state_msgs and not snapshot.values.get("summary"):
                    prior = await load_prior_conversation(config, inp.thread_id)
                    if prior:
                        logger.info("Resuming archived conversation: thread=%s", inp.thread_id)
                        inputs["summary"] = prior

            async for chunk in graph.astream_events(
                inputs, config=config, version="v2"
            ):
                kind = chunk["event"]

                if kind == "on_chat_model_stream":
                    data_chunk = chunk["data"]["chunk"]
                    langgraph_node = chunk["metadata"]["langgraph_node"]

                    if langgraph_node == "agent":
                        content = ""
                        if hasattr(data_chunk, "content"):
                            content = data_chunk.content
                        elif isinstance(data_chunk, dict):
                            content = data_chunk.get("content", "")

                        if isinstance(content, list):
                            content = "".join(
                                c.get("text", "")
                                for c in content
                                if isinstance(c, dict)
                            )

                        if content:
                            coach_parts[-1] += content
                            yield {
                                "event": "token",
                                "data": json.dumps(
                                    {"content": content}, ensure_ascii=False
                                ),
                            }

                elif kind == "on_chat_model_end":
                    output = chunk["data"]["output"]
                    tool_calls = extract_tool_calls_safe(output)

                    usage_metadata = extract_usage_metadata(output)
                    if usage_metadata:
                        usage = normalize_usage(usage_metadata)
                        tokens_used += usage["total_tokens"]
                        logger.info(
                            "token_usage input=%d output=%d total=%d",
                            usage["input_tokens"],
                            usage["output_tokens"],
                            usage["total_tokens"],
                        )
                        yield {
                            "event": "token_usage",
                            "data": json.dumps(usage),
                        }
                    else:
                        logger.debug(
                            "usage_metadata not found for output type=%s",
                            type(output).__name__,
                        )

                    for tc in tool_calls:
                        raw_name = (
                            tc.get("name")
                            if isinstance(tc, dict)
                            else getattr(tc, "name", "")
                        )
                        t_id = (
                            tc.get("id")
                            if isinstance(tc, dict)
                            else getattr(tc, "id", "")
                        )
                        t_args = (
                            tc.get("args")
                            if isinstance(tc, dict)
                            else getattr(tc, "args", {})
                        )

                        t_name_lower = (raw_name or "").lower()

                        if t_name_lower in ALLOWED_UI_TOOLS:
                            logger.info("UI tool invoked: %s", t_name_lower)
                            yield {
                                "event": "ask_user",
                                "data": json.dumps(
                                    {
                                        "name": t_name_lower,
                                        "id": t_id,
                                        "input": t_args,
                                    }
                                ),
                            }
                        elif t_name_lower in NOTIFIABLE_BACKEND_TOOLS:
                            coach_parts.append("")  # araçtan sonraki metin ayrı paragraf
                            if t_name_lower == "create_workout_plan":
                                plan_created = True
                            logger.info(
                                "Backend tool invoked: %s", t_name_lower
                            )
                            yield {
                                "event": "tool_use_notification",
                                "data": json.dumps(
                                    {
                                        "name": t_name_lower,
                                        "message": (
                                            "Planın güncelleniyor..."
                                            if t_name_lower == "apply_plan_changes"
                                            else "Antrenman programın oluşturuluyor..."
                                        ),
                                        "id": t_id,
                                    }
                                ),
                            }

            yield {"event": "status", "data": json.dumps({"status": "finished"})}

        except asyncio.CancelledError:
            raise
        except Exception:
            logger.exception("Stream error: thread=%s", inp.thread_id)
            yield {"event": "error", "data": json.dumps({"content": "Bir hata oluştu."})}
        finally:
            # Kota sayımı sunucuda: istemcinin bildirdiği sayı artık sayılmıyor.
            _spawn(record_token_usage(config, tokens_used))
            if app_language:
                coach_text = "\n\n".join(p.strip() for p in coach_parts if p.strip())
                _spawn(
                    record_chat_history(
                        config,
                        inp.thread_id,
                        app_language,
                        turn_in + [{"role": "coach", "text": coach_text}],
                        plan_created=plan_created,
                    )
                )

    # Grafik, istemciden bağımsız bir görevde sonuna kadar çalışır ve olayları kuyruğa
    # yazar; SSE yalnızca kuyruğu okur. Kullanıcı cevap gelirken uygulamadan çıkarsa
    # eskiden çalışma iptal oluyordu: Bedrock çağrısı yine ücretleniyor ama kotaya
    # yazılmıyor, plan kuruluyorsa yarıda kalıyordu. Şimdi plan kurulur, durum
    # kaydedilir, kullanım sayılır.
    queue: asyncio.Queue = asyncio.Queue()

    async def pump():
        try:
            async for evt in event_generator():
                queue.put_nowait(evt)
        finally:
            queue.put_nowait(None)

    _spawn(pump())

    async def stream():
        while (evt := await queue.get()) is not None:
            yield evt

    return EventSourceResponse(stream())


if __name__ == "__main__":
    port = int(os.getenv("PORT", "8001"))
    uvicorn.run("main:app", host="0.0.0.0", port=port)
