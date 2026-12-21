// Antrenman detayı (sayfa sheet'i): tip, başlık, üç rakam, not; tamamla ("Nasıldı?"),
// geri al, düzenle, sil. Ana Sayfa'nın gün kartıyla aynı dil. Yön sözleşmesi .impeccable/surfaces/ altında.

import { router, useLocalSearchParams } from "expo-router";
import { SymbolView } from "expo-symbols";
import React, { useCallback, useContext, useEffect, useState } from "react";
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { initialWindowMetrics } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";

import { WORKOUT_SHEET_DETENT } from "@/components/calendar/workoutSheetOptions";
import {
  EditWorkoutSheet,
  type EditPayload,
} from "@/components/calendar/EditWorkoutSheet";
import {
  CompleteSheet,
  type CompletePayload,
} from "@/components/home/CompleteSheet";
import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { ScreenLoader } from "@/components/ui/ScreenLoader";
import { WorkoutTypeTag } from "@/components/ui/WorkoutTypeMark";
import { API_URL } from "@/constants/Config";
import { intlLocale } from "@/i18n";
import {
  displayStatus,
  formatPace,
  fromDateKey,
  toDateKey,
  type Workout,
} from "@/lib/workouts";
import { useTheme } from "@/theme/ThemeContext";
import { opacity, type Theme } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/useThemedStyles";
import { AuthContext } from "@/utils/authContext";

type Load = "loading" | "ready" | "error";

export default function WorkoutDetail() {
  const { t } = useTranslation();
  const { colors, theme } = useTheme();
  const { height: windowHeight } = useWindowDimensions();
  const sheetOpenHeight =
    (windowHeight - (initialWindowMetrics?.insets.top ?? 0)) *
    WORKOUT_SHEET_DETENT;
  const styles = useThemedStyles(makeStyles);
  const { getValidToken, refreshUserData } = useContext(AuthContext);
  // canReschedule: Takvim bu antrenmanın sunucunun taşıyacağı kaçan zincirde olduğunu söyler
  const { workoutId, canReschedule } = useLocalSearchParams<{
    workoutId: string;
    canReschedule?: string;
  }>();
  const todayKey = toDateKey(new Date());

  const [workout, setWorkout] = useState<Workout | null>(null);
  const [load, setLoad] = useState<Load>("loading");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [completeOpen, setCompleteOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);

  const api = useCallback(
    async (path: string, init: RequestInit = {}) => {
      const token = await getValidToken();
      if (!token) throw new Error("no token");
      const res = await fetch(`${API_URL}${path}`, {
        ...init,
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          ...(init.headers ?? {}),
        },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res;
    },
    [getValidToken],
  );

  const fetchWorkout = useCallback(async () => {
    if (!workoutId) return;
    try {
      const res = await api(`/workouts/${workoutId}/`);
      setWorkout(await res.json());
      setLoad("ready");
    } catch {
      setLoad((prev) => (prev === "ready" ? prev : "error"));
    }
  }, [api, workoutId]);

  useEffect(() => {
    fetchWorkout();
  }, [fetchWorkout]);

  // --- Aksiyonlar ---
  const submitResult = async (p: CompletePayload) => {
    if (!workout) return;
    // Geçmiş bir günü sonradan işaretlerken sonuç o güne yazılır (seri ve haftalık km doğru kalsın)
    const at =
      workout.scheduled_date < todayKey
        ? (() => {
            const d = fromDateKey(workout.scheduled_date);
            d.setHours(12);
            return d;
          })()
        : new Date();
    await api(`/results/`, {
      method: "POST",
      body: JSON.stringify({
        workout: workout.id,
        actual_distance: p.distanceKm,
        actual_duration: p.durationMin,
        feeling: p.feeling,
        user_notes: p.note,
        completed_at: at.toISOString(),
      }),
    });
    setCompleteOpen(false);
    await Promise.all([fetchWorkout(), refreshUserData()]);
  };

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch {
      setError(t("detail.actionError"));
    } finally {
      setBusy(false);
    }
  };

  const undo = () =>
    Alert.alert(t("detail.undoTitle"), t("detail.undoBody"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("detail.undo"),
        style: "destructive",
        onPress: () =>
          run(async () => {
            if (!workout?.result) return;
            await api(`/results/${workout.result.id}/`, { method: "DELETE" });
            await api(`/workouts/${workout.id}/`, {
              method: "PATCH",
              body: JSON.stringify({
                status: "scheduled",
                is_completed: false,
              }),
            });
            await Promise.all([fetchWorkout(), refreshUserData()]);
          }),
      },
    ]);

  const remove = () =>
    Alert.alert(t("detail.deleteTitle"), t("detail.deleteBody"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("detail.delete"),
        style: "destructive",
        onPress: () =>
          run(async () => {
            if (!workout) return;
            await api(`/workouts/${workout.id}/`, { method: "DELETE" });
            await refreshUserData();
            router.back();
          }),
      },
    ]);

  const saveEdit = async (p: EditPayload) => {
    if (!workout) return;
    const res = await api(`/workouts/${workout.id}/`, {
      method: "PATCH",
      body: JSON.stringify(p),
    });
    setWorkout(await res.json());
    setEditOpen(false);
  };

  // --- Görünüm ---
  // Sheet'in dış görünümü her durumda aynı View kalır: iOS form sheet içeriğin kökü
  // değişince yeni içeriği çizmiyor (yükleme bitince sheet boş kalıyordu)
  // Form sheet'te flex: 1 sheet'i doldurmuyor, kök içeriği kadar kalıyor: yükleyici ve hata
  // en üste, tutamacın altına yapışıyordu. Yüksekliği açılış boyuna sabitleyip ortalıyoruz.
  const openHeight = { height: sheetOpenHeight };
  if (load === "loading") {
    return (
      <View style={[styles.screen, openHeight]}>
        <ScreenLoader />
      </View>
    );
  }
  if (load !== "ready" || !workout) {
    return (
      <View style={[styles.screen, styles.center, openHeight]}>
        <View style={styles.errorBlock}>
          <AppText
            variant="body"
            color={colors.text.secondary}
            style={styles.centerText}
          >
            {t("detail.loadError")}
          </AppText>
          <Button
            label={t("common.retry")}
            kind="secondary"
            onPress={fetchWorkout}
          />
        </View>
      </View>
    );
  }

  const status = displayStatus(workout, todayKey);
  const done = status === "completed";
  const missed = status === "missed" || status === "skipped";
  const isFuture = workout.scheduled_date > todayKey;
  const isToday = workout.scheduled_date === todayKey;
  const type = workout.workout_type;
  const result = workout.result;
  const num = new Intl.NumberFormat(intlLocale(), { maximumFractionDigits: 1 });

  const km = done && result ? result.actual_distance : workout.planned_distance;
  const mins =
    done && result ? result.actual_duration : workout.planned_duration;
  const pace = formatPace(
    done && result ? result.actual_pace_seconds : workout.target_pace_seconds,
  );
  const dateLabel = new Intl.DateTimeFormat(intlLocale(), {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(fromDateKey(workout.scheduled_date));

  return (
    <View style={styles.screen}>
      {/* Form sheet ilk çocuğu ScrollView olan içeriği kendi kaydırmasına bağlıyor ve içerik sheet'in
          dışına kayıyor (sheet boş görünüyordu). Önde boş bir katman bunu engelliyor; silme. */}
      <View style={StyleSheet.absoluteFill} pointerEvents="none" />
      <ScrollView
        contentContainerStyle={styles.body}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.bar}>
          <Pressable
            onPress={() => router.back()}
            accessibilityRole="button"
            accessibilityLabel={t("detail.close")}
            hitSlop={(theme.layout.minTouch - theme.layout.roundControl) / 2}
            style={({ pressed }) => [
              styles.close,
              pressed && styles.closePressed,
            ]}
          >
            <SymbolView
              name="xmark"
              size={14}
              tintColor={colors.text.primary}
              weight="bold"
            />
          </Pressable>
          {!done ? (
            // Düzenle ikincil bir eylem: kapatma düğmesiyle aynı nötr dil, turuncu yalnızca ana eylemde
            <Pressable
              onPress={() => setEditOpen(true)}
              accessibilityRole="button"
              hitSlop={(theme.layout.minTouch - theme.layout.roundControl) / 2}
              style={({ pressed }) => [
                styles.editPill,
                pressed && styles.closePressed,
              ]}
            >
              <SymbolView
                name="pencil"
                size={13}
                tintColor={colors.text.primary}
                weight="semibold"
              />
              <AppText
                variant="subhead"
                style={styles.editLabel}
                maxFontSizeMultiplier={1.3}
              >
                {t("detail.edit")}
              </AppText>
            </Pressable>
          ) : null}
        </View>

        <View style={styles.head}>
          <View style={styles.tagRow}>
            <WorkoutTypeTag type={type} />
            {done ? (
              <StatusBadge
                symbol="checkmark.circle.fill"
                color={colors.success}
                label={t("status.completed")}
              />
            ) : missed ? (
              <StatusBadge
                symbol="xmark.circle.fill"
                color={colors.danger}
                label={t(`status.${status}`)}
              />
            ) : null}
          </View>
          <AppText variant="largeTitle" accessibilityRole="header">
            {workout.title}
          </AppText>
          <AppText variant="subhead" color={colors.text.secondary}>
            {(isToday ? `${t("home.today")} · ` : "") +
              dateLabel.charAt(0).toLocaleUpperCase(intlLocale()) +
              dateLabel.slice(1)}
          </AppText>
        </View>

        <View style={styles.nums}>
          <Stat
            value={km ? num.format(km) : "–"}
            unit={t("common.km")}
            label={t("home.distance")}
          />
          <Stat
            value={mins ? String(mins) : "–"}
            unit={t("common.min")}
            label={t("home.duration")}
          />
          {pace ? <Stat value={pace} label={t("home.pace")} /> : null}
        </View>

        {done && result ? (
          <View style={styles.resultLines}>
            <AppText variant="subhead" color={colors.text.secondary}>
              {t("detail.planned", {
                km: num.format(workout.planned_distance),
                min: workout.planned_duration,
              })}
            </AppText>
            <AppText variant="subhead">
              {t("home.felt", { feeling: t(`feeling.${result.feeling}`) })}
              {result.user_notes ? ` · ${result.user_notes}` : ""}
            </AppText>
          </View>
        ) : null}

        <View style={styles.section}>
          <AppText
            variant="footnote"
            color={colors.text.secondary}
            style={styles.sectionLabel}
          >
            {t("detail.note")}
          </AppText>
          <View style={styles.noteCard}>
            <AppText
              variant="body"
              color={
                workout.description
                  ? colors.text.primary
                  : colors.text.secondary
              }
            >
              {workout.description || t("detail.noNote")}
            </AppText>
          </View>
        </View>

        {error ? (
          <AppText
            variant="subhead"
            color={colors.danger}
            accessibilityLiveRegion="polite"
          >
            {error}
          </AppText>
        ) : null}

        <View style={styles.actions}>
          {done ? (
            <Button
              label={t("detail.undo")}
              icon="arrow.uturn.backward"
              kind="secondary"
              onPress={undo}
              loading={busy}
            />
          ) : isFuture ? (
            <View style={styles.hint}>
              <SymbolView
                name="clock"
                size={15}
                tintColor={colors.text.secondary}
              />
              <AppText variant="subhead" color={colors.text.secondary}>
                {t("detail.futureHint")}
              </AppText>
            </View>
          ) : (
            <Button
              label={t("home.complete")}
              icon="checkmark"
              onPress={() => setCompleteOpen(true)}
              loading={busy}
            />
          )}

          {missed && canReschedule === "1" ? (
            <Button
              label={t("calendar.reschedule")}
              icon="calendar.badge.clock"
              kind="secondary"
              onPress={() =>
                // Takvime dönülür; erteleme sheet'ini orası açar (tek erteleme akışı)
                router.navigate({
                  pathname: "/(protected)/(tabs)/calendar",
                  params: { reschedule: String(Date.now()) },
                })
              }
            />
          ) : null}

          <Pressable
            onPress={remove}
            disabled={busy}
            accessibilityRole="button"
            hitSlop={8}
            style={({ pressed }) => [styles.delete, pressed && styles.dim]}
          >
            <SymbolView name="trash" size={14} tintColor={colors.danger} />
            <AppText variant="subhead" color={colors.danger}>
              {t("detail.delete")}
            </AppText>
          </Pressable>
        </View>
      </ScrollView>

      <CompleteSheet
        workout={workout}
        visible={completeOpen}
        onClose={() => setCompleteOpen(false)}
        onSubmit={submitResult}
      />
      <EditWorkoutSheet
        workout={workout}
        visible={editOpen}
        onClose={() => setEditOpen(false)}
        onSave={saveEdit}
      />
    </View>
  );
}

function Stat({
  value,
  unit,
  label,
}: {
  value: string;
  unit?: string;
  label: string;
}) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  return (
    <View accessible accessibilityLabel={`${label}: ${value} ${unit ?? ""}`}>
      <AppText
        variant="title1"
        style={styles.statValue}
        maxFontSizeMultiplier={1.5}
      >
        {value}
        {unit ? (
          <AppText
            variant="subhead"
            color={colors.text.secondary}
            style={styles.statUnit}
          >
            {` ${unit}`}
          </AppText>
        ) : null}
      </AppText>
      <AppText variant="footnote" color={colors.text.secondary}>
        {label}
      </AppText>
    </View>
  );
}

function StatusBadge({
  symbol,
  color,
  label,
}: {
  symbol: "checkmark.circle.fill" | "xmark.circle.fill";
  color: string;
  label: string;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.badge}>
      <SymbolView name={symbol} size={14} tintColor={color} />
      <AppText variant="footnote" color={color} style={styles.badgeText}>
        {label}
      </AppText>
    </View>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: t.colors.background },
    center: { alignItems: "center", justifyContent: "center" },
    centerText: { textAlign: "center" },
    errorBlock: { gap: t.space.md, padding: t.space.xl, alignSelf: "stretch" },
    bar: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: -t.space.sm,
    },
    close: {
      width: t.layout.roundControl,
      height: t.layout.roundControl,
      borderRadius: t.radius.pill,
      backgroundColor: t.colors.surfaceVariant,
      alignItems: "center",
      justifyContent: "center",
    },
    closePressed: { backgroundColor: t.colors.borderStrong },
    editPill: {
      flexDirection: "row",
      alignItems: "center",
      gap: t.space.xs + t.space.xxs,
      minHeight: t.layout.roundControl,
      paddingHorizontal: t.space.md + t.space.xxs,
      borderRadius: t.radius.pill,
      backgroundColor: t.colors.surfaceVariant,
    },
    editLabel: { fontWeight: "600" },
    body: {
      padding: t.layout.screenPadding,
      paddingTop: t.space.xl,
      gap: t.space.xl,
      paddingBottom: t.space.xxxl,
    },
    head: { gap: t.space.sm },
    tagRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: t.space.sm,
      marginBottom: t.space.xs,
    },
    badge: { flexDirection: "row", alignItems: "center", gap: t.space.xs },
    badgeText: { fontWeight: "600" },
    nums: {
      flexDirection: "row",
      flexWrap: "wrap",
      columnGap: t.space.xl,
      rowGap: t.space.md,
    },
    statValue: { fontWeight: "800", fontVariant: ["tabular-nums"] },
    statUnit: { fontWeight: "600" },
    resultLines: { gap: t.space.xs, marginTop: -t.space.sm },
    section: { gap: t.space.sm },
    sectionLabel: { fontWeight: "600", paddingHorizontal: t.space.lg },
    noteCard: {
      backgroundColor: t.colors.surface,
      borderRadius: t.radius.lg,
      padding: t.space.lg,
    },
    actions: { gap: t.space.lg, marginTop: t.space.sm },
    hint: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: t.space.sm,
      paddingVertical: t.space.md,
    },
    delete: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      alignSelf: "center",
      gap: t.space.xs,
      minHeight: t.layout.minTouch,
      paddingHorizontal: t.space.lg,
    },
    dim: { opacity: opacity.muted },
  });
