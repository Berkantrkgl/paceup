// Planın haftaları, ay ızgarası ve erteleme günleri. Tarihler yerel YYYY-MM-DD.

import {
  displayStatus,
  fromDateKey,
  toDateKey,
  type Program,
  type Workout,
} from "./workouts";

export type PlanWeek = {
  /** 1'den başlar */
  index: number;
  startKey: string;
  endKey: string;
  plannedKm: number;
  doneKm: number;
  runs: Workout[];
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** İki yerel tarih arasındaki gün farkı (yaz saati kaymalarından etkilenmez). */
export function daysBetween(fromKey: string, toKey: string): number {
  const a = fromDateKey(fromKey);
  const b = fromDateKey(toKey);
  return Math.round(
    (Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) -
      Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) /
      DAY_MS,
  );
}

export function addDays(key: string, n: number): string {
  const d = fromDateKey(key);
  return toDateKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n));
}

/** Günün haftasının pazartesisi. */
export function mondayOf(key: string): string {
  return addDays(key, -((fromDateKey(key).getDay() + 6) % 7));
}

/**
 * Bir günün plan haftası (1..n); plan haftaları takvim haftasıdır (pazartesi–pazar), 1. hafta
 * planın başladığı günü içeren haftadır. Planın ilk ve son haftasının dışındaysa null.
 */
export function planWeekOf(program: Program, key: string): number | null {
  const first = mondayOf(program.start_date);
  if (key < first || key > addDays(mondayOf(program.end_date), 6)) return null;
  return Math.floor(daysBetween(first, key) / 7) + 1;
}

export function isRun(w: Workout | null | undefined): w is Workout {
  return !!w && w.workout_type !== "rest";
}

/**
 * Planın her haftası: tarih aralığı, planlanan ve yapılan km. Sonda koşusu olmayan haftalar
 * (bitiş günü bir sonraki haftaya taşınınca, ya da duration_weeks fazla geldiğinde) düşer;
 * bu yüzden planWeekOf'un verdiği hafta bu listenin boyunu aşabilir.
 */
export function planWeeks(
  program: Program,
  workouts: Workout[],
  todayKey: string,
): PlanWeek[] {
  const first = mondayOf(program.start_date);
  const count = Math.max(
    program.duration_weeks || 0,
    daysBetween(first, mondayOf(program.end_date)) / 7 + 1,
  );
  const weeks: PlanWeek[] = Array.from({ length: count }, (_, i) => ({
    index: i + 1,
    startKey: addDays(first, i * 7),
    endKey: addDays(first, i * 7 + 6),
    plannedKm: 0,
    doneKm: 0,
    runs: [],
  }));
  for (const w of workouts) {
    if (!isRun(w)) continue;
    const n = planWeekOf(program, w.scheduled_date);
    if (!n || !weeks[n - 1]) continue;
    const week = weeks[n - 1];
    week.runs.push(w);
    week.plannedKm += w.planned_distance || 0;
    if (displayStatus(w, todayKey) === "completed") {
      week.doneKm += w.result?.actual_distance ?? w.planned_distance ?? 0;
    }
  }
  for (const week of weeks) {
    week.runs.sort((a, b) => a.scheduled_date.localeCompare(b.scheduled_date));
  }
  let end = weeks.length;
  while (end > 1 && weeks[end - 1].runs.length === 0) end--;
  return weeks.slice(0, end);
}

/**
 * Kaçırılan antrenmanların taşınabileceği günler: bugünden sonraki haftanın sonuna kadar,
 * planın koşu günlerine denk gelenler (sunucu planı o günden itibaren yeniden dizer).
 */
export function rescheduleDays(
  workouts: Workout[],
  todayKey: string,
): string[] {
  const runDays = new Set<number>();
  for (const w of workouts) {
    if (isRun(w)) runDays.add((fromDateKey(w.scheduled_date).getDay() + 6) % 7);
  }
  if (!runDays.size) return [];
  const today = fromDateKey(todayKey);
  const untilSunday = 6 - ((today.getDay() + 6) % 7);
  const out: string[] = [];
  for (let i = 0; i <= untilSunday + 7; i++) {
    const key = addDays(todayKey, i);
    if (runDays.has((fromDateKey(key).getDay() + 6) % 7)) out.push(key);
  }
  return out;
}

/** Bugünden geriye doğru ardışık kaçırılan koşular (en eskisi başta). */
export function trailingMissed(
  workouts: Workout[],
  todayKey: string,
): Workout[] {
  const past = workouts
    .filter((w) => isRun(w) && w.scheduled_date < todayKey)
    .sort((a, b) => a.scheduled_date.localeCompare(b.scheduled_date));
  const out: Workout[] = [];
  for (let i = past.length - 1; i >= 0; i--) {
    const s = displayStatus(past[i], todayKey);
    if (s === "missed") out.unshift(past[i]);
    else break;
  }
  return out;
}

export type ReschedulePreview = {
  /** Taşınan her antrenmanın yeni tarihi */
  moves: { workout: Workout; toKey: string }[];
  /** Kaydırmadan sonra planın son günü */
  newEndKey: string;
};

/**
 * Sunucunun erteleme algoritmasının istemci tarafı önizlemesi (backend/apps/programs/views.py
 * → reschedule): bugüne kadarki kesintisiz tamamlanmamış zincir (bugün dahil) ve gelecekteki
 * bütün antrenmanlar sırasıyla, seçilen günden itibaren planın haftanın günlerine yerleşir.
 * Yalnızca önizleme içindir; kaydı sunucu yapar.
 */
export function previewReschedule(
  workouts: Workout[],
  todayKey: string,
  startKey: string,
): ReschedulePreview {
  const all = [...workouts].sort(
    (a, b) =>
      a.scheduled_date.localeCompare(b.scheduled_date) ||
      a.id.localeCompare(b.id),
  );
  const weekday = (key: string) => (fromDateKey(key).getDay() + 6) % 7;
  const active = new Set(all.map((w) => weekday(w.scheduled_date)));
  if (!active.size) [1, 3, 5].forEach((d) => active.add(d));

  const upToToday = all.filter((w) => w.scheduled_date <= todayKey);
  const chain: Workout[] = [];
  for (let i = upToToday.length - 1; i >= 0; i--) {
    if (upToToday[i].is_completed) break;
    chain.unshift(upToToday[i]);
  }
  const toShift = [...chain, ...all.filter((w) => w.scheduled_date > todayKey)];

  const moves: ReschedulePreview["moves"] = [];
  let cursor = startKey;
  for (const w of toShift) {
    let guard = 0;
    while (!active.has(weekday(cursor)) && guard++ <= 30)
      cursor = addDays(cursor, 1);
    moves.push({ workout: w, toKey: cursor });
    cursor = addDays(cursor, 1);
  }

  const moved = new Map(moves.map((m) => [m.workout.id, m.toKey]));
  const newEndKey = all.reduce((max, w) => {
    const k = moved.get(w.id) ?? w.scheduled_date;
    return k > max ? k : max;
  }, "");
  return { moves, newEndKey };
}

/**
 * İki yerel tarih arası, tekrarsız: "7–13 Eyl", "7 Eyl – 1 Kas 2026", "28 Ara 2026 – 4 Oca 2027".
 * Hermes'te formatRange olmayabilir; ay/yıl tekrarı elle düşürülür (ay adının yeri dile göre).
 */
export function formatDateRange(
  locale: string,
  startKey: string,
  endKey: string,
  withYear = false,
): string {
  const a = fromDateKey(startKey);
  const b = fromDateKey(endKey);
  const sameYear = a.getFullYear() === b.getFullYear();
  const sameMonth = sameYear && a.getMonth() === b.getMonth();
  const f = (o: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, o);
  const year = withYear ? { year: "numeric" as const } : null;
  if (sameMonth) {
    const month = f({ month: "short" }).format(b);
    const tail = withYear ? ` ${b.getFullYear()}` : "";
    // Türkçe ay sona gelir ("7–13 Eyl"), İngilizce başa ("Sep 7–13")
    return locale.startsWith("tr")
      ? `${a.getDate()}–${b.getDate()} ${month}${tail}`
      : `${month} ${a.getDate()}–${b.getDate()}${withYear ? `, ${b.getFullYear()}` : ""}`;
  }
  const left = f({
    day: "numeric",
    month: "short",
    ...(withYear && !sameYear ? year : null),
  }).format(a);
  const right = f({ day: "numeric", month: "short", ...year }).format(b);
  return `${left} – ${right}`;
}
