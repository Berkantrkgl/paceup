from langchain_core.tools import tool
from langchain_core.runnables import RunnableConfig
from pydantic import BaseModel, Field, field_validator
from langchain_aws import ChatBedrockConverse
from langgraph.prebuilt import InjectedState
from typing import List, Optional, Literal, Annotated, Dict
import datetime
import json
import logging
import math
import re

from agent.utils.helper_functions import call_api, fetch_user_info_for_program_creation, get_me
from agent.utils.config import *
from agent.utils.prompts import language_name, normalize_language

logger = logging.getLogger(__name__)


from agent.utils.helper_agents import extract_planner_context

# Planner bağlamı çıkarımı için Haiku 4.5 — Nova Lite kullanıcının sözünü
# bozuyordu ("interval istemiyorum" → 3 tip yasak gibi). Haiku daha sadık çıkarır.
tool_summarizer_llm = ChatBedrockConverse(
    model=HAIKU_45,
    region_name=BEDROCK_REGION,
    temperature=0,
    max_tokens=4096,
    config=CHAT_CLIENT_CONFIG,
)

# Plan üretimi için Sonnet — modül load'da bir kez kurulur, her create_workout_plan
# çağrısında yeniden kurmuyoruz (boto3 client + auth chain init'i pahalı).
planner_llm = ChatBedrockConverse(
    model=SONNET_46,
    temperature=0,
    # 12 haftalık plan ~4.6k çıktı token'ı; 24 hafta varsayılan sınırda kesilirdi.
    max_tokens=16000,
    region_name=BEDROCK_REGION,
    disable_streaming=True,
    config=PLANNER_CLIENT_CONFIG,
)

# Planner bir antrenmana başlık vermezse
FALLBACK_WORKOUT_TITLE = {"tr": "Koşu", "en": "Run"}

def map_day_name_to_int(day_name: str) -> int:
    mapping = {
        'mon': 0, 'monday': 0, 'pzt': 0, 'pazartesi': 0,
        'tue': 1, 'tuesday': 1, 'sal': 1, 'salı': 1,
        'wed': 2, 'wednesday': 2, 'çar': 2, 'çarşamba': 2,
        'thu': 3, 'thursday': 3, 'per': 3, 'perşembe': 3,
        'fri': 4, 'friday': 4, 'cum': 4, 'cuma': 4,
        'sat': 5, 'saturday': 5, 'cmt': 5, 'cumartesi': 5,
        'sun': 6, 'sunday': 6, 'paz': 6, 'pazar': 6
    }
    cleaned = str(day_name).lower().strip()[:3]
    return mapping.get(cleaned, 0)

def generate_available_slots(start_date_str: str, duration_weeks: int, selected_days: List[str]) -> List[Dict]:
    """
    Kullanıcının 'Müsaitim' dediği TÜM günleri listeler.
    Filtreleme yapmaz (Onu LLM yapacak).
    """
    try:
        start_date = datetime.datetime.strptime(start_date_str, "%Y-%m-%d").date()
    except:
        start_date = datetime.date.today() + datetime.timedelta(days=1)

    target_weekdays = {map_day_name_to_int(d) for d in selected_days}
    
    slots = []
    # Tarama limiti (Hafta sayısı * 7 gün + tampon)
    scan_limit = (duration_weeks * 7) + 7 
    current_date = start_date
    
    for _ in range(scan_limit):
        days_diff = (current_date - start_date).days
        week_num = (days_diff // 7) + 1
        
        if week_num > duration_weeks:
            break

        # Sadece kullanıcının müsait olduğu günleri havuza ekle
        if current_date.weekday() in target_weekdays:
            slots.append({
                "offset": days_diff,
                "date": current_date.strftime("%Y-%m-%d"),
                "day_name": current_date.strftime("%A"),
                "week_num": week_num
            })
            
        current_date += datetime.timedelta(days=1)

    return slots


# ============================================================
# 2. PYTHON LOGIC (Güncellenmiş Pace ve Slot Mantığı)
# ============================================================

def extract_json_from_llm_response(content: str) -> dict:
    """
    LLM response'undan JSON'ı güvenli bir şekilde parse eder.
    1. Önce code block içindeki JSON'ı arar (```json ... ```)
    2. Bulamazsa ilk { ... } bloğunu dener
    3. İkisi de başarısız olursa exception fırlatır
    """
    # 1. Code block içindeki JSON'ı dene (büyük/küçük harf fark etmez)
    code_block_match = re.search(r"```(?:json)?\s*([\s\S]*?)```", content, re.IGNORECASE)
    if code_block_match:
        try:
            return json.loads(code_block_match.group(1).strip())
        except json.JSONDecodeError:
            pass

    # 2. Ham içeriği dene (LLM direkt JSON döndürdüyse)
    try:
        return json.loads(content.strip())
    except json.JSONDecodeError:
        pass

    # 3. İlk { ... } bloğunu bul ve dene
    brace_match = re.search(r"\{[\s\S]*\}", content)
    if brace_match:
        try:
            return json.loads(brace_match.group(0))
        except json.JSONDecodeError:
            pass

    raise ValueError(f"LLM response içinde geçerli JSON bulunamadı. Response: {content[:300]}")


PLANNER_FIELDS = (
    "day_offset",
    "workout_type",
    "distance_km",
    "target_pace_seconds",
    "title",
    "description",
)


def normalize_planner_workouts(items) -> list:
    """Planner çıktısını sözlük listesine çevirir. Kısa biçim (alan adsız dizi) ve
    eski biçim (alan adlı nesne) ikisi de kabul edilir; bozuk satırlar atlanır."""
    if not isinstance(items, list):
        raise ValueError("workouts bir liste değil")
    out = []
    for w in items:
        if isinstance(w, list) and len(w) >= 4:
            out.append(dict(zip(PLANNER_FIELDS, w)))
        elif isinstance(w, dict):
            out.append(w)
    return out


def calculate_duration(pace_seconds: int, distance: float) -> int:
    """
    Pace (sn/km) ve mesafe (km) ile süreyi hesaplar.
    Sonuç 5'in katına yuvarlanır (35, 40, 45 dk gibi).
    """
    if distance <= 0 or pace_seconds <= 0:
        return 0
    raw_minutes = (distance * pace_seconds) / 60
    return int(math.ceil(raw_minutes / 5) * 5)





class CreatePlanInput(BaseModel):
    title: str = Field(..., description="Programın başlığı (Örn: Maraton Yolculuğu)")
    start_date: str = Field(..., description="YYYY-MM-DD formatında başlangıç tarihi")
    # Uygulama 4–24 hafta sunuyor; sınır yoksa model plan boyunu (ve Sonnet
    # prompt'unu/çıktısını) keyfi büyütebiliyordu.
    duration_weeks: int = Field(..., ge=1, le=24, description="Programın toplam kaç hafta süreceği (1-24)")
    description: Optional[str] = Field(default="", description="Kullanıcının hedefi veya özel isteği")
    
    # YENİ PARAMETRELER - LLM bunları chat'ten anlayarak dolduracak
    selected_days: List[str] = Field(
        ..., 
        description="Kullanıcının koşmak istediği günler. Örn: ['Mon', 'Wed', 'Fri']. MUTLAKA chat geçmişinden al."
    )
    long_run_day: Optional[str] = Field(
        default=None,
        description="Kullanıcının uzun koşu için tercih ettiği gün (Örn: 'Sun'). Eğer kullanıcı belirtmediyse null gönder."
    )
    goal: str = Field(
        ...,
        description="Kullanıcının koşu hedefi (Örn: '10K', 'Maraton', 'Kilo Verme'). Chat geçmişinden al."
    )
    language: Optional[str] = Field(
        default=None,
        description="Konuşmanın dili, ISO kodu (Örn: 'tr', 'en'). Antrenman başlıkları ve açıklamaları bu dilde yazılır."
    )

@tool(args_schema=CreatePlanInput)
async def create_workout_plan(
    title: str,
    start_date: str,
    duration_weeks: int,
    description: str,
    selected_days: List[str],
    long_run_day: Optional[str],
    goal: str,
    config: RunnableConfig,
    state: Annotated[dict, InjectedState],
    language: Optional[str] = None,
) -> str:
    """
    Kullanıcının profiline ve koşu bilimi kurallarına (80/20 kuralı, toparlanma dengesi) uygun antrenman programı oluşturur.
    Not: Bu araç sadece kullanıcı hedef, başlangıç tarihi, koşu günleri ve süreyi netleştirdiğinde çağrılmalıdır.

    Args:
        title (str): Programın yaratıcı başlığı (Örn: "Berkan'ın maraton hazırlık programı").
        start_date (str): Başlangıç tarihi (YYYY-MM-DD formatında).
        duration_weeks (int): Programın hafta olarak süresi.
        description (str): Programın açıklaması.
        selected_days (List[str]): Kullanıcının koşmak istediği günler (Örn: ['Mon', 'Wed', 'Fri']).
        long_run_day (Optional[str]): Uzun koşu günü tercihi (Örn: 'Sun' veya null).
        goal (str): Kullanıcının hedefi (Örn: '10K', 'Maraton').
        language (Optional[str]): Konuşmanın dili (Örn: 'tr', 'en').

    Returns:
        str: İşlem sonucunu (başarı/hata) belirten durum mesajı.
    """
    # Plan metinlerinin dili: koçun verdiği kod → uygulamanın dili → Türkçe (eski uygulama)
    plan_language = (
        normalize_language(language)
        or normalize_language((config.get("configurable") or {}).get("app_language"))
        or "tr"
    )
    plan_language_name = language_name(plan_language)
    logger.info(f"🚀 Planlama başladı: {title} (dil={plan_language})")
    logger.info(f"📅 Seçilen Günler (LLM'den): {selected_days}")
    logger.info(f"🔥 Uzun Koşu Günü (LLM'den): {long_run_day}")
    logger.info(f"🎯 Hedef (LLM'den): {goal}")

    # --- ADIM 1: USER CONTEXT ÇEKME ---
    try:
        full_context = await fetch_user_info_for_program_creation(config)
        if "error" in full_context:
            return f"HATA: Kullanıcı verileri alınamadı: {full_context['error']}"

        profile = full_context.get("user_profile", {})
        
        current_pace = profile.get("current_pace")

        if not current_pace:
            pace_info = "BİLİNMİYOR (Kullanıcı hızını bilmiyor, koşuya YENİ BAŞLAYAN/ACEMİ seviyesinde.)"
            beginner_warning = "- DİKKAT: Kullanıcı acemi! İlk haftalarda mesafeleri çok kısa tut (Örn: 2-3km) ve antrenmanlara yürüyüş molaları ('easy' günlerde) ekleyebileceğini belirten başlıklar kullan."
        else:
            pace_info = f"{current_pace} sn/km"
            beginner_warning = ""

        max_dist = profile.get("max_distance", 0.0)
        weight = profile.get("weight")
        height = profile.get("height")
        gender = profile.get("gender")

    except Exception as e:
        logger.error(f"❌ Context Fetch Hatası: {e}")
        return "HATA: Profil verilerine şu an ulaşılamıyor."

    # --- ADIM 2: ARTIK STATE YERİNE DOĞRUDAN PARAMETRELERDEN ALIYORUZ ---
    if not selected_days or len(selected_days) == 0:
        return "HATA: Koşu günleri parametresi boş geldi. LLM chat geçmişinden 'selected_days' bilgisini çıkarmalı."
    
    workouts_per_week = len(selected_days)
    final_goal = goal or description

    # --- ADIM 3: PLANNER BAĞLAMI ÇIKAR ---
    logger.info("📝 Planner için kullanıcı tercihleri çıkarılıyor...")
    messages = state.get("messages", [])

    constraints = {"forbidden_types": [], "has_health_constraint": False}
    try:
        chat_context_summary, constraints = await extract_planner_context(
            tool_summarizer_llm,
            messages,
            goal=final_goal,
            summary=state.get("summary") or "",
        )
        logger.info(
            f"✅ Planner Bağlamı Alındı ({len(chat_context_summary)} karakter) "
            f"| kısıtlamalar={constraints}"
        )
    except Exception as e:
        logger.error(f"⚠️ Planner bağlamı çıkarma hatası: {e}")
        chat_context_summary = state.get("summary", "")

    # --- ADIM 4: SLOT HAVUZU ---
    available_slots = generate_available_slots(start_date, duration_weeks, selected_days)

    # [LONG_RUN_DAY] etiketi sadece long gerçekten plana girecekse anlamlı.
    # long YASAK ise etiketi hiç basmıyoruz — modelin "yok saymasını" beklemek
    # yerine kısıtlamayı kodda uyguluyoruz.
    long_is_forbidden = "long" in constraints.get("forbidden_types", [])
    if long_is_forbidden:
        long_run_weekday = -1
        logger.info("🚫 long YASAK — [LONG_RUN_DAY] etiketi slot'lara basılmıyor")
    else:
        long_run_weekday = map_day_name_to_int(long_run_day) if long_run_day else -1

    slots_payload = ""
    for slot in available_slots:
        day_idx = map_day_name_to_int(slot['day_name'])
        lr_tag = " [LONG_RUN_DAY]" if day_idx == long_run_weekday else ""
        slots_payload += f"day_offset={slot['offset']}, date={slot['date']}, day={slot['day_name']}{lr_tag}, week={slot['week_num']}\n"

    # --- ADIM 5: LLM PROMPT ---
    system_prompt = f"""Koşu koçu olarak {duration_weeks} haftalık antrenman programı oluştur.

KULLANICI: {gender}, {height}cm, {weight}kg | Pace: {pace_info} | Max mesafe: {max_dist}km | Hedef: {final_goal}
{beginner_warning}

BAĞLAM — KULLANICI KISITLAMALARI VE TERCİHLERİ:
{chat_context_summary}

ÖNCELİK SIRASI:
1. BAĞLAM en yüksek önceliklidir. "YASAK" işaretli tipi ASLA koyma. "AĞIRLIKLI"/"MİNİMAL" tercihlerine uy. BAĞLAM bir tipi yasaklasa bile koşu bilimine sadık, dolu bir program kur — kalan tiplerle çeşitlilik sağla.
2. Güvenlik kuralları (aşağıda) — esnetilemez.
3. BAĞLAM'da hiç kısıtlama/tercih yoksa varsayılan iskeleti uygula.

GÜVENLİK KURALLARI (esnetilemez):
- BAĞLAM'da veya "Hedef" satırında sakatlık / iyileşme / "yeni dönüyorum" geçiyorsa: interval ve tempo koyma, long'u minimal ve kısa tut, easy ağırlıklı git, mesafe artışını çok yavaş yap.
- Haftalık toplam mesafe artışı max %10 (baz: {max_dist}km).
- Acemi kullanıcı: ilk 2 hafta hiçbir antrenman 5km'yi geçmesin, interval/tempo koyma.
- Her slot tek antrenman. Arka arkaya zorlu antrenman (interval/tempo/long) koyma — aralarına easy gir.

VARSAYILAN İSKELET (sadece BAĞLAM boşsa):
- Haftada 1 kaliteli (interval/tempo) + 1 long + geri kalanı easy. 80/20: easy mesafesi long/tempo/interval'den kısa.
- [LONG_RUN_DAY] etiketli slot → "long" tipi.

BAŞLIK VE AÇIKLAMA:
- DİL: Her "title" ve "description" {plan_language_name} yazılır (bu istemin Türkçe olması önemli değil).
- Başlıklar yaratıcı ve motive edici olsun.
- "description": interval → zorunlu detay (tekrar/mesafe/dinlenme). tempo → opsiyonel yapı. easy/long → boş string.

MÜSAİT SLOTLAR:
{slots_payload}
ÇIKTI — Yalnızca aşağıdaki JSON, başka metin yok. Her hafta tam {workouts_per_week} antrenman.
Her antrenman alan adı OLMAYAN bir dizidir, sıra sabittir:
[day_offset, workout_type, distance_km, target_pace_seconds, title, description]
- day_offset: integer, yukarıdaki offset değerlerinden biri
- workout_type: "easy" | "tempo" | "interval" | "long"
- distance_km: float, örn 5.0
- target_pace_seconds: integer, sn/km. Kullanıcının mevcut pace'i {pace_info}; easy daha yavaş, tempo biraz hızlı, interval en hızlı, long orta-yavaş
- title: {plan_language_name} yaratıcı başlık
- description: interval/tempo detayı, değilse ""
Örnek: {{"workouts": [[0, "easy", 4.0, 400, "...", ""], [2, "interval", 5.0, 330, "...", "..."]]}}"""

    # DEBUG: prompt kullanıcının boy/kilo/cinsiyet/sakatlık bilgilerini içerir.
    logger.debug(f"📋 Planner Prompt:\n{system_prompt}")

    # --- ADIM 6: AI ÇAĞRISI ---
    # Bozuk ya da sınırda kesilmiş çıktıda bir kez yeniden dener (eskiden bütün
    # çıktı ücreti boşa gidip kullanıcı hata görüyordu).
    raw_workouts = None
    for attempt in (1, 2):
        try:
            response = await planner_llm.ainvoke(system_prompt)
        except Exception as e:
            logger.error(f"❌ AI Çağrı Hatası: {e}")
            return "HATA: AI planı oluştururken bir hata yaptı."
        stop = (response.response_metadata or {}).get("stopReason")
        usage = getattr(response, "usage_metadata", None) or {}
        logger.info(
            "Planner çıktısı: deneme=%d stop=%s output_tokens=%s",
            attempt,
            stop,
            usage.get("output_tokens"),
        )
        if stop == "max_tokens":
            logger.error("❌ Plan çıktısı sınırda kesildi (deneme %d)", attempt)
            continue
        try:
            ai_data = extract_json_from_llm_response(response.content)
            raw_workouts = normalize_planner_workouts(ai_data.get("workouts", []))
        except ValueError as e:
            logger.error(f"❌ AI JSON Parse Hatası (deneme {attempt}): {e}")
            continue
        if raw_workouts:
            break
    if not raw_workouts:
        return "HATA: AI planı geçerli bir formatta oluşturamadı."
    logger.debug(f"🤖 Planner LLM Çıktısı ({len(raw_workouts)} antrenman): {json.dumps(raw_workouts, ensure_ascii=False)}")

    # --- ADIM 7: MATEMATİK VE BACKEND PAYLOAD ---
    final_workout_objects = []
    valid_offsets = {s['offset'] for s in available_slots}

    for w in raw_workouts:
        offset = w.get("day_offset")
        if offset not in valid_offsets: continue

        try:
            dist = float(w.get("distance_km") or 0)
            pace = int(w.get("target_pace_seconds") or 480)
        except (TypeError, ValueError):
            continue  # bozuk satır planı düşürmesin
        w_type = w.get("workout_type") if w.get("workout_type") in ("easy", "tempo", "interval", "long") else "easy"
        duration = calculate_duration(pace, dist)

        final_workout_objects.append({
            "day_offset": offset,
            "title": w.get("title") or FALLBACK_WORKOUT_TITLE.get(plan_language, "Run"),
            "description": w.get("description", ""),
            "workout_type": w_type,
            "distance_km": dist,
            "target_pace_seconds": pace,
            "duration_minutes": duration
        })

    api_payload = {
        "title": title,
        "start_date": start_date,
        "duration_weeks": duration_weeks,
        "description": final_goal,
        "running_days": [map_day_name_to_int(d) for d in selected_days],
        "workouts": final_workout_objects
    }

    res = await call_api("POST", "/programs/create_ai_plan/", config, data=api_payload)
    
    if "error" in res: return f"API HATASI: {res['error']}"

    base = f"✅ '{title}' programın oluşturuldu! Haftada {workouts_per_week} gün beraber koşuyoruz. İlk antrenmanın takvimine işlendi."
    if not (config.get("configurable") or {}).get("app_language"):
        return base  # mağazadaki eski sürümde plan kartı yok: uzun özet orada işe yarıyor

    # v2: uygulama hemen altında plan kartını (haftalar, km, günler) gösteriyor. Pacer'ın
    # aynı bilgileri listelemesi kalabalık ve token israfıydı: iki kısa, sıcak cümle.
    first = min(final_workout_objects, key=lambda w: w["day_offset"], default=None)
    first_line = ""
    if first:
        first_date = datetime.datetime.strptime(start_date, "%Y-%m-%d").date() + datetime.timedelta(
            days=first["day_offset"]
        )
        first_line = (
            f" İlk antrenman: {first_date.isoformat()} ({WEEKDAY_NAMES[first_date.weekday()]}), "
            f"{first['workout_type']} {first['distance_km']} km, \"{first['title']}\"."
        )
    return (
        base
        + first_line
        + " CEVAP KURALI: Kullanıcıya EN FAZLA 2 kısa cümle yaz: sıcak bir tebrik ve ilk antrenman "
        "(hangi gün, ne). Planın özetini (başlangıç, süre, günler, haftalar) liste hâlinde TEKRAR "
        "YAZMA ve başlık kullanma: uygulama hemen altında plan kartını gösteriyor."
    )



# ============================================================
# 📱 UI TOOLS (Frontend Triggers)
# ============================================================

@tool
def request_runner_profile():
    """
    Call this tool FIRST when starting a new plan flow.
    Triggers the 'Profile Confirmation Modal' on the Frontend.
    Used to verify: Weight, Current Pace, Experience Level.
    No arguments needed (Frontend pre-fills data).
    """
    return "UI_TRIGGER: PROFILE_UPDATE_MODAL"

@tool
def request_program_setup():
    """
    CONDITIONAL STEP 2: Call this ONLY IF the user hasn't specified ALL FOUR essential program details:
    1. A Goal (e.g., 'Marathon', '5K').
    2. Difficulty Level (e.g., 'Beginner', 'Advanced').
    3. Start Date (e.g., 'Tomorrow', 'Next Monday').
    4. Duration/End Date (e.g., '12 weeks', 'Until April').
    
    Triggers the Comprehensive Setup Modal.
    """
    return "UI_TRIGGER: PROGRAM_SETUP_MODAL"

@tool
def request_availability_preferences():
    """
    CONDITIONAL STEP 3: Call this tool to set the WEEKLY SCHEDULE logic.
    Triggers a Modal that asks for:
    1. Frequency: How many days per week the user wants to run.
    2. Availability: Which specific days they are available (Must be >= Frequency).
    3. Long Run: Preferred day for the long run (Optional, selected from available days).
    """
    return "UI_TRIGGER: AVAILABILITY_MODAL"

@tool
def request_plan_confirmation(message: str) -> str:
    """
    FINAL STEP before creating a workout plan. Call this tool RIGHT BEFORE calling create_workout_plan.
    Triggers a confirmation widget on the Frontend with the given message.
    The user can respond with 'Yes', 'No', or a custom input (e.g., feedback/adjustment request).

    Args:
        message: The confirmation question to display to the user (e.g., 'Programını oluşturmaya hazır mısın?')
    """
    return "UI_TRIGGER: PLAN_CONFIRMATION_MODAL"


# ============================================================
# ✏️ AKTİF PLANI DEĞİŞTİRME (yalnızca v1.1 uygulamasına açık; bkz. nodes.py)
# ============================================================

WEEKDAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]


async def _active_program(config: RunnableConfig) -> dict:
    me = await get_me(config)
    pid = me.get("active_program_id") if isinstance(me, dict) else None
    if not pid:
        return {"error": "no_active_plan"}
    return await call_api("GET", f"/programs/{pid}/", config)


@tool
async def get_active_plan(config: RunnableConfig) -> str:
    """
    Kullanıcının AKTİF planındaki antrenmanları id'leriyle listeler (geçen haftadan itibaren).
    Kullanıcı mevcut planında bir değişiklik istediğinde (günü taşı, mesafeyi değiştir,
    hafiflet, antrenman ekle/çıkar) değişikliği önermeden ÖNCE çağır. Argüman yok.
    """
    program = await _active_program(config)
    if program.get("error") == "no_active_plan":
        return "Kullanıcının aktif planı yok. Değişiklik yerine yeni plan akışını öner."
    if "error" in program:
        return f"HATA: Plan okunamadı: {program['error']}"

    today = datetime.date.today()
    since = today - datetime.timedelta(days=7)
    lines = [
        f"PLAN: {program.get('title')} | {program.get('start_date')} → {program.get('end_date')} | "
        f"bugün {today.isoformat()} ({WEEKDAY_NAMES[today.weekday()]})",
        "id | tarih (gün) | tip | km | pace sn/km | durum | başlık",
    ]
    for w in program.get("workouts", []):
        try:
            d = datetime.date.fromisoformat(w["scheduled_date"])
        except (KeyError, ValueError):
            continue
        if d < since:
            continue
        lines.append(
            f"{w.get('id')} | {d.isoformat()} ({WEEKDAY_NAMES[d.weekday()]}) | {w.get('workout_type')} | "
            f"{w.get('planned_distance')} | {w.get('target_pace_seconds') or '-'} | {w.get('status')} | {w.get('title')}"
        )
    # Gün adını tarihe çevirirken model yanılıyordu ("cumartesi" → pazartesi): takvim ver
    monday = today - datetime.timedelta(days=today.weekday())
    weeks = [
        ("Bu hafta", monday),
        ("Gelecek hafta", monday + datetime.timedelta(days=7)),
        ("Ondan sonraki hafta", monday + datetime.timedelta(days=14)),
    ]
    lines.append(
        "HAFTALAR: "
        + "; ".join(
            f"{name}: {m.isoformat()} (Mon) – {(m + datetime.timedelta(days=6)).isoformat()} (Sun)"
            for name, m in weeks
        )
    )
    cal = [today + datetime.timedelta(days=i) for i in range(22)]
    lines.append(
        "TAKVİM (gün adlarını tarihe çevirirken YALNIZCA bunu kullan): "
        + ", ".join(f"{d.isoformat()} {WEEKDAY_NAMES[d.weekday()]}" for d in cal)
    )
    lines.append(
        "KURALLAR: completed antrenmanlar ve geçmiş günler değiştirilemez; bir güne tek antrenman; "
        "missed bir antrenman ileri bir güne taşınabilir. 'Bu hafta' bugünün haftası (pazartesi–pazar)."
    )
    return "\n".join(lines)


class PlanChange(BaseModel):
    action: Literal["move", "update", "remove", "add"] = Field(
        ..., description="move: başka güne taşı; update: alanları değiştir; remove: kaldır; add: yeni antrenman"
    )
    workout_id: Optional[str] = Field(default=None, description="move/update/remove için get_active_plan'daki id")
    date: Optional[str] = Field(default=None, description="move/add için YYYY-MM-DD (get_active_plan'daki TAKVİM'den)")
    weekday: Optional[Literal["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]] = Field(
        default=None,
        description="move/add için ZORUNLU: date'in haftanın hangi günü olduğu (TAKVİM'deki gibi). Uyuşmazsa değişiklik reddedilir.",
    )
    workout_type: Optional[Literal["easy", "tempo", "interval", "long"]] = None
    distance_km: Optional[float] = None
    target_pace_seconds: Optional[int] = Field(default=None, description="sn/km")
    title: Optional[str] = Field(default=None, description="Konuşmanın dilinde başlık")
    description: Optional[str] = Field(default=None, description="interval/tempo detayı, konuşmanın dilinde")


class ApplyChangesInput(BaseModel):
    changes: List[PlanChange] = Field(..., min_length=1, max_length=60)


@tool(args_schema=ApplyChangesInput)
async def apply_plan_changes(changes: List[PlanChange], config: RunnableConfig) -> str:
    """
    Onaylanan değişiklikleri kullanıcının aktif planına uygular (hepsi ya da hiçbiri).
    YALNIZCA kullanıcı request_change_confirmation ile değişikliği ONAYLADIKTAN sonra çağır.
    """
    # Model gün adını tarihe çevirirken yanılabiliyor (2027-01-04'ü cumartesi sandı):
    # niyet edilen gün adıyla tarih uyuşmazsa hiçbir şey uygulanmaz, model düzeltir.
    for c in changes:
        data = c.model_dump() if hasattr(c, "model_dump") else dict(c)
        if data.get("action") in ("move", "add"):
            try:
                d = datetime.date.fromisoformat(str(data.get("date")))
            except ValueError:
                return f"HATA: Geçersiz tarih {data.get('date')}; hiçbir şey değişmedi."
            actual = WEEKDAY_NAMES[d.weekday()]
            if not data.get("weekday"):
                return "HATA: move/add için weekday zorunlu; hiçbir şey değişmedi. TAKVİM'e bakıp tekrar dene."
            if data["weekday"] != actual:
                return (
                    f"HATA: {d.isoformat()} bir {actual} günü, {data['weekday']} değil. Hiçbir şey "
                    "değişmedi. TAKVİM'den doğru tarihi bul; kullanıcıya yanlış tarih söylediysen düzelt."
                )

    program = await _active_program(config)
    if "error" in program:
        return "HATA: Aktif plan bulunamadı; değişiklik uygulanmadı."
    payload = {
        "changes": [
            {
                k: v
                for k, v in (c.model_dump() if hasattr(c, "model_dump") else dict(c)).items()
                if v is not None and k != "weekday"
            }
            for c in changes
        ]
    }
    res = await call_api("POST", f"/programs/{program['id']}/apply_changes/", config, data=payload)
    if "error" in res and "reschedule_limit" in str(res["error"]):
        return (
            "HATA: Kullanıcının bu ayki erteleme hakkı (2/2) doldu; taşıma yapılmadı, hiçbir şey "
            "değişmedi. Bunu nazikçe söyle: taşıma yerine o günü hafifletebilir ya da kaldırabilirsin "
            "(bunlar hak harcamaz) veya Premium'la sınırsız taşıyabilir."
        )
    if "error" in res:
        logger.warning("apply_changes reddedildi: %s", res["error"])
        return (
            f"HATA: Değişiklik uygulanmadı ({res['error']}). Hiçbir şey değişmedi; "
            "sorunu düzeltip tekrar dene ya da kullanıcıya açıkla."
        )
    return (
        f"✅ Plan güncellendi: {res.get('moved_or_updated', 0)} antrenman değişti, "
        f"{res.get('removed', 0)} kaldırıldı, {res.get('added', 0)} eklendi. Plan bitişi: {res.get('end_date')}. "
        + (
            f"Bir erteleme hakkı kullanıldı; bu ay {res.get('remaining_reschedules')} hak kaldı. "
            if res.get("used_reschedule")
            else ""
        )
        + "Kullanıcıya ne değiştiğini tek kısa paragrafla söyle."
    )


@tool
def request_change_confirmation(message: str) -> str:
    """
    Aktif plandaki bir değişikliği uygulamadan HEMEN ÖNCE çağır (apply_plan_changes'tan önce).
    Uygulamada onay kartı açar: Evet / başka bir şey iste / vazgeç.

    Args:
        message: Değişikliğin kısa açıklaması, konuşmanın dilinde
            (Örn: 'Cumartesi uzun koşunu pazara taşıyorum ve mesafeyi 14 km'ye indiriyorum. Onaylıyor musun?')
    """
    return "UI_TRIGGER: CHANGE_CONFIRMATION_MODAL"
