import json
import logging
from typing import Literal

from dotenv import load_dotenv
from langchain_aws import ChatBedrockConverse
from langchain_core.messages import AIMessage, SystemMessage
from langgraph.types import StreamWriter

from agent.utils.helper_agents import split_for_summary, summarize_messages
from agent.utils.helper_functions import fetch_user_context_data
from agent.utils.config import (
    BEDROCK_REGION,
    CHAT_CLIENT_CONFIG,
    HAIKU_45,
    NOVA_LITE_2,
)
from agent.utils.prompts import (
    AGENT_SYSTEM_PROMPT_TEMPLATE,
    coach_name,
    language_reminder,
    language_rule,
    plan_change_rules,
)
from agent.utils.state import State
from agent.utils.tools import (
    apply_plan_changes,
    create_workout_plan,
    get_active_plan,
    request_change_confirmation,
    request_availability_preferences,
    request_plan_confirmation,
    request_program_setup,
    request_runner_profile,
)

logger = logging.getLogger(__name__)
load_dotenv(".env", override=False)

SUMMARIZE_THRESHOLD = 50
# Özetten sonra ham hâliyle tutulan son mesaj sayısı (en fazla)
SUMMARY_KEEP = 12

# Mağazadaki v1.0 uygulamasının bildiği araçlar
LEGACY_UI_TOOLS = [
    request_program_setup,
    request_availability_preferences,
    request_runner_profile,
    request_plan_confirmation,
]
LEGACY_BACKEND_TOOLS = [create_workout_plan]
# v1.1 (isteğe language ekleyen uygulama): aktif planı değiştirme
PLAN_CHANGE_UI_TOOLS = [request_change_confirmation]
PLAN_CHANGE_BACKEND_TOOLS = [get_active_plan, apply_plan_changes]

# Graf düğümleri bütün araçları tanır; modele hangilerinin sunulduğu istemciye göre değişir
ui_tool_list = LEGACY_UI_TOOLS + PLAN_CHANGE_UI_TOOLS
backend_tool_list = LEGACY_BACKEND_TOOLS + PLAN_CHANGE_BACKEND_TOOLS

summarization_llm = ChatBedrockConverse(
    model=NOVA_LITE_2,
    region_name=BEDROCK_REGION,
    temperature=0.5,
    max_tokens=4096,
    config=CHAT_CLIENT_CONFIG,
)


def initialize_llm() -> ChatBedrockConverse:
    try:
        return ChatBedrockConverse(
            model=HAIKU_45,
            region_name=BEDROCK_REGION,
            temperature=0.7,
            max_tokens=4096,
            config=CHAT_CLIENT_CONFIG,
        )
    except Exception as e:
        logger.error("LLM init failed: %s", e)
        raise


llm = initialize_llm()
llm_with_tools = llm.bind_tools(LEGACY_UI_TOOLS + LEGACY_BACKEND_TOOLS)
llm_with_all_tools = llm.bind_tools(ui_tool_list + backend_tool_list)


async def summarizer(state: State):
    messages = state.get("messages", [])

    if len(messages) >= SUMMARIZE_THRESHOLD:
        # Son turlar özetlenmeden kalır; kesim bir kullanıcı mesajında
        cut = split_for_summary(messages, SUMMARY_KEEP)
        logger.info("Summarizing %d of %d messages", cut, len(messages))
        new_summary = await summarize_messages(
            summarization_llm, messages[:cut], state.get("summary", "")
        )
        logger.info("Summary updated (%d chars)", len(new_summary))
        return {
            "messages": messages[cut:] + ["summarize_command"],
            "summary": new_summary,
        }

    # Eşik altında değişiklik yok: bütün geçmişi yeniden yazmak her turda checkpoint'e
    # gereksiz bir kopya bırakıyordu.
    return {}


async def agent(state: State, config, writer: StreamWriter):
    messages = state.get("messages", [])
    current_summary = state.get("summary", "")

    # Form yanıtlarından gelen tercihler (main.py ham yanıttan yazar)
    user_prefs_copy = dict(state.get("user_preferences") or {})

    user_ctx = await fetch_user_context_data(config)
    app_language = (config.get("configurable") or {}).get("app_language")
    formatted_sys_prompt = AGENT_SYSTEM_PROMPT_TEMPLATE.format(
        coach_name=coach_name(app_language),
        language_rule=language_rule(app_language),
        language_reminder=language_reminder(app_language),
        plan_change_rules=plan_change_rules(app_language),
        summary=current_summary or "Henüz bir özet bulunmuyor.",
        user_info=json.dumps(user_ctx, ensure_ascii=False),
    )

    if user_prefs_copy.get("program_mode") == "ai_decide":
        formatted_sys_prompt += (
            "\n\n[GİZLİ SİSTEM NOTU]: Kullanıcı program süresini (hafta sayısını) "
            "SENİN belirlemeni istedi ('ai_decide'). Lütfen kullanıcının seçtiği "
            "hedefe (goal), profiline ve mevcut pace'ine bakarak en ideal program "
            "süresini KENDİN belirle (Örn: 5K için 4-6 hafta, Maraton için 16-20 "
            "hafta vb.). Planlama yaparken ve 'create_workout_plan' aracını "
            "çağırırken 'duration_weeks' argümanına hesapladığın bu sayıyı gönder."
        )

    sys_msg = SystemMessage(content=formatted_sys_prompt)
    messages_for_llm = [sys_msg] + with_cache_point(messages)

    logger.debug("Agent loop: %d messages", len(messages_for_llm))

    model = llm_with_all_tools if app_language else llm_with_tools
    response = await model.ainvoke(messages_for_llm, config)
    return {"messages": [response]}


CACHE_POINT = {"cachePoint": {"type": "default"}}


def with_cache_point(messages: list) -> list:
    """Son mesajın sonuna Bedrock önbellek noktası ekler (durumdaki mesaj değişmez).

    Araçlar + sistem istemi + geçmiş bir sonraki adımda önbellekten okunur (~%10 fiyat);
    bir form akışı 6–7 adım sürüyor ve her adım bütün geçmişi yeniden gönderiyordu.
    Önek Haiku'nun alt sınırından (~4k token) kısaysa Bedrock sessizce önbelleklemez.
    """
    if not messages:
        return messages
    last = messages[-1]
    content = last.content
    if isinstance(content, str):
        blocks = [{"type": "text", "text": content}] if content.strip() else []
    elif isinstance(content, list):
        blocks = list(content)
    else:
        return messages
    if not blocks:
        return messages
    return messages[:-1] + [last.model_copy(update={"content": blocks + [CACHE_POINT]})]


def route_tools(state: State) -> Literal["backend_tools", "ui_tools", "END"]:
    messages = state["messages"]
    last_message = messages[-1]

    if not isinstance(last_message, AIMessage) or not last_message.tool_calls:
        return "END"

    tool_name = last_message.tool_calls[0]["name"]

    if any(t.name == tool_name for t in ui_tool_list):
        return "ui_tools"
    return "backend_tools"
