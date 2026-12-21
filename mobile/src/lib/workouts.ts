// Antrenman ve program tipleri + tarih/hafta yardımcıları.
// Tarihler her zaman yerel YYYY-MM-DD; toISOString() Türkiye'de günü bir geri kaydırır.

import type { WorkoutType } from "@/theme/tokens";

export type WorkoutStatus = "scheduled" | "completed" | "missed" | "skipped";
export type Feeling = "easy" | "normal" | "hard";

export type WorkoutResult = {
  id: string;
  actual_distance: number;
  actual_duration: number;
  actual_pace_seconds: number;
  feeling: Feeling;
  user_notes: string;
};

export type Workout = {
  id: string;
  program: string;
  title: string;
  description: string;
  workout_type: WorkoutType;
  scheduled_date: string; // YYYY-MM-DD
  planned_distance: number; // km
  planned_duration: number; // dk
  target_pace_seconds: number | null;
  status: WorkoutStatus;
  is_completed: boolean;
  result: WorkoutResult | null;
};

export type Program = {
  id: string;
  title: string;
  goal: string;
  start_date: string;
  end_date: string;
  duration_weeks: number;
  /** Koşu günleri, 0 = pazartesi */
  running_days?: number[];
  created_at?: string;
  status: "active" | "completed" | "archived" | string;
  total_workouts_count: number;
  completed_workouts_count: number;
  current_week_calculated: number;
  progress_percent: number;
  workouts: Workout[];
};

/** Yerel tarihten YYYY-MM-DD. */
export function toDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** YYYY-MM-DD → yerel gece yarısı. */
export function fromDateKey(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}

/** Verilen günün haftasının pazartesisinden başlayan 7 gün. */
export function weekDays(today: Date): Date[] {
  const mondayOffset = (today.getDay() + 6) % 7; // 0 = pazartesi
  const monday = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate() - mondayOffset,
  );
  return Array.from(
    { length: 7 },
    (_, i) =>
      new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i),
  );
}

/**
 * Ekranda gösterilecek durum. Sunucu geçmiş günleri yalnızca /workouts/ çağrısında
 * "missed" yapar; /programs/ eski durumu döndürebilir, o yüzden burada da türetilir.
 */
export function displayStatus(w: Workout, todayKey: string): WorkoutStatus {
  if (w.is_completed || w.status === "completed") return "completed";
  if (w.status === "skipped") return "skipped";
  if (w.scheduled_date < todayKey) return "missed";
  return "scheduled";
}

/** 390 sn → "6:30" */
export function formatPace(seconds: number | null | undefined): string | null {
  if (!seconds || seconds <= 0) return null;
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}
