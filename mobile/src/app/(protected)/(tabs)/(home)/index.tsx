// Ana Sayfa — "Bu hafta": haftanın 7 günü, seçili günün kartı (Pacer'ın cümlesi ve yanıtlarıyla),
// sıradaki koşu, plan ilerlemesi ve toplamlar. Yön sözleşmesi .impeccable/surfaces/ altında.
// Başlık iOS'un büyük başlığı: (home)/_layout.tsx'te açılır, kaydırınca küçülür.

import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { SymbolView, type SFSymbol } from "expo-symbols";
import React, {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";

import {
  CompleteSheet,
  type CompletePayload,
} from "@/components/home/CompleteSheet";
import { DayCard, type PacerReply } from "@/components/home/DayCard";
import { WeekStrip, type StripDay } from "@/components/home/WeekStrip";
import { HomeTour } from "@/components/tour/HomeTour";
import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { PacerAvatar } from "@/components/ui/PacerAvatar";
import { API_URL } from "@/constants/Config";
import { intlLocale } from "@/i18n";
import {
  displayStatus,
  formatPace,
  fromDateKey,
  toDateKey,
  weekDays,
  type Program,
  type Workout,
} from "@/lib/workouts";
import { useTheme } from "@/theme/ThemeContext";
import type { Theme } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/useThemedStyles";
import { AuthContext } from "@/utils/authContext";
import { registerForPushNotifications } from "@/utils/notifications";
import { PaceSpinner } from "@/components/ui/PaceSpinner";

type Load = "loading" | "ready" | "error";

export default function HomeScreen() {
  const { t } = useTranslation();
  const { colors, theme } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const { user, getValidToken, refreshUserData } = useContext(AuthContext);

  const [program, setProgram] = useState<Program | null>(null);
  const [load, setLoad] = useState<Load>("loading");
  const [refreshing, setRefreshing] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [celebrateKey, setCelebrateKey] = useState<string | null>(null);

  // Tur vurguları (HomeTour)
  const workoutRef = useRef<View>(null);
  const progressLinkRef = useRef<View>(null);
  const statsRef = useRef<View>(null);

  const todayKey = toDateKey(new Date());
  const [selectedKey, setSelectedKey] = useState(todayKey);

  // paceup:///?day=YYYY-MM-DD — bildirim ya da bağlantı haftanın bir gününü açabilir
  const { day } = useLocalSearchParams<{ day?: string }>();
  useEffect(() => {
    if (day && /^\d{4}-\d{2}-\d{2}$/.test(day)) setSelectedKey(day);
  }, [day]);

  // --- Veri ---
  const fetchProgram = useCallback(async () => {
    try {
      const token = await getValidToken();
      if (!token) throw new Error("no token");
      const res = await fetch(`${API_URL}/programs/`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      const list: Program[] = Array.isArray(json) ? json : (json.results ?? []);
      setProgram(list.find((p) => p.status === "active") ?? null);
      setLoad("ready");
    } catch {
      setLoad((prev) => (prev === "ready" ? prev : "error"));
    }
  }, [getValidToken]);

  useFocusEffect(
    useCallback(() => {
      fetchProgram();
      refreshUserData();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [fetchProgram]),
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      registerForPushNotifications(getValidToken).catch(() => {});
    }, 2500);
    return () => clearTimeout(timer);
  }, [getValidToken]);

  useEffect(() => {
    if (!celebrateKey) return;
    const timer = setTimeout(() => setCelebrateKey(null), 1500);
    return () => clearTimeout(timer);
  }, [celebrateKey]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.all([fetchProgram(), refreshUserData()]);
    } finally {
      setRefreshing(false);
    }
  }, [fetchProgram, refreshUserData]);

  // --- Türetilmiş ---
  const byDate = useMemo(() => {
    const map = new Map<string, Workout>();
    for (const w of program?.workouts ?? []) {
      // Aynı güne iki kayıt düşerse koşu olan kazanır
      const prev = map.get(w.scheduled_date);
      if (!prev || prev.workout_type === "rest") map.set(w.scheduled_date, w);
    }
    return map;
  }, [program]);

  const days: StripDay[] = useMemo(
    () =>
      weekDays(fromDateKey(todayKey)).map((date) => {
        const key = toDateKey(date);
        const w = byDate.get(key) ?? null;
        const isRest = !w || w.workout_type === "rest";
        return {
          key,
          date,
          workout: w,
          status: isRest ? "rest" : displayStatus(w, todayKey),
        };
      }),
    [byDate, todayKey],
  );

  const selected =
    days.find((d) => d.key === selectedKey) ??
    days.find((d) => d.key === todayKey)!;
  const selectedRun =
    selected.workout && selected.workout.workout_type !== "rest"
      ? selected.workout
      : null;
  const isTodaySelected = selected.key === todayKey;

  const num = new Intl.NumberFormat(intlLocale(), { maximumFractionDigits: 1 });
  const weekdayLong = new Intl.DateTimeFormat(intlLocale(), {
    weekday: "long",
  });
  const dayShort = new Intl.DateTimeFormat(intlLocale(), {
    weekday: "short",
    day: "numeric",
  });

  const runs = days
    .map((d) => d.workout)
    .filter((w): w is Workout => !!w && w.workout_type !== "rest");
  const plannedKm = runs.reduce((s, w) => s + (w.planned_distance || 0), 0);
  const doneKm = runs
    .filter((w) => displayStatus(w, todayKey) === "completed")
    .reduce(
      (s, w) => s + (w.result?.actual_distance ?? w.planned_distance ?? 0),
      0,
    );

  const nextRun = useMemo(
    () =>
      (program?.workouts ?? [])
        .filter(
          (w) =>
            w.workout_type !== "rest" &&
            w.scheduled_date > todayKey &&
            !w.is_completed,
        )
        .sort((a, b) => a.scheduled_date.localeCompare(b.scheduled_date))[0] ??
      null,
    [program, todayKey],
  );

  const firstName = user?.first_name || user?.username || "";
  const planEnded = !!program && program.end_date < todayKey;
  const hasPlan = !!program && !planEnded;
  const streak = user?.current_streak ?? 0;

  const pacerLine = (() => {
    if (!selectedRun)
      return isTodaySelected ? t("pacerLine.rest") : t("pacerLine.restOther");
    const status = displayStatus(selectedRun, todayKey);
    const vars = {
      name: firstName,
      km: num.format(selectedRun.planned_distance),
      pace: formatPace(selectedRun.target_pace_seconds) ?? "",
    };
    if (status === "completed")
      return isTodaySelected
        ? t("pacerLine.done", vars)
        : t("pacerLine.pastDone");
    if (status === "missed" || status === "skipped")
      return t("pacerLine.missed");
    if (!isTodaySelected) return t("pacerLine.future", vars);
    // Aynı gün hep aynı cümle; günler arasında değişir
    const variant = (Number(todayKey.slice(-2)) % 2) as 0 | 1;
    const type = selectedRun.workout_type as Exclude<
      typeof selectedRun.workout_type,
      "rest"
    >;
    if (type === "tempo" && !vars.pace) return t("pacerLine.tempo_0", vars);
    return t(`pacerLine.${type}_${variant}`, vars);
  })();

  // --- Aksiyonlar ---
  const askPacer = (prefill: string) =>
    router.navigate({
      pathname: "/(protected)/(tabs)/plans",
      params: { prefill },
    });

  const openWorkout = (w: Workout) =>
    router.push({
      pathname: "/(protected)/(tabs)/calendar/workout-detail",
      params: { workoutId: w.id },
    });

  // Pacer'ın cümlesine hazır yanıtlar — en fazla iki, tek satıra sığsın: bugün için
  // "koşamam" + "planı değiştir", kaçan gün için telafi
  const replies: PacerReply[] = (() => {
    const list: PacerReply[] = [];
    if (
      selectedRun &&
      (selected.status === "missed" || selected.status === "skipped")
    ) {
      list.push({
        label: t("pacerChips.makeUp"),
        onPress: () =>
          askPacer(
            t("pacerPrompts.makeUp", {
              day: weekdayLong.format(selected.date),
              title: selectedRun.title,
            }),
          ),
      });
      return list;
    }
    if (!isTodaySelected) return list;
    if (selectedRun && selected.status === "scheduled") {
      list.push({
        label: t("pacerChips.cantRun"),
        onPress: () => askPacer(t("pacerPrompts.cantRun")),
      });
    }
    list.push({
      label: t("pacerChips.changePlan"),
      onPress: () => askPacer(t("pacerPrompts.changePlan")),
    });
    return list;
  })();

  const submitResult = async (p: CompletePayload) => {
    if (!selectedRun) return;
    const token = await getValidToken();
    if (!token) throw new Error("no token");
    // Sonuç kaydı antrenmanı sunucuda "completed" yapar (activity/signals.py); ayrı PATCH gerekmez.
    const res = await fetch(`${API_URL}/results/`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        workout: selectedRun.id,
        actual_distance: p.distanceKm,
        actual_duration: p.durationMin,
        feeling: p.feeling,
        user_notes: p.note,
        completed_at: new Date().toISOString(),
      }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    setSheetOpen(false);
    setCelebrateKey(selectedRun.scheduled_date);
    await Promise.all([fetchProgram(), refreshUserData()]);
  };

  // --- Görünüm ---
  const title =
    hasPlan || load !== "ready"
      ? t("home.title")
      : t("home.titleNoPlan", { name: firstName });

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: insets.top + theme.space.sm,
            // Sekme çubuğu içeriğin üstünde (iOS'un kendi çubuğu): son satır altında kalmasın
            paddingBottom: insets.bottom + theme.space.xl,
          },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.text.secondary}
          />
        }
      >
        {/* Büyük yazıda seri hapı başlığın altına iner; başlık kelime ortasından bölünmez */}
        <View style={styles.headerGroup}>
          <View style={styles.header}>
            <AppText
              variant="largeTitle"
              accessibilityRole="header"
              style={styles.title}
            >
              {title}
            </AppText>
            {streak > 0 ? <StreakPill count={streak} /> : null}
          </View>
          {hasPlan && load === "ready" ? (
            <AppText variant="subhead" color={colors.text.secondary}>
              {t("home.weekKm", {
                done: num.format(doneKm),
                planned: num.format(plannedKm),
              })}
            </AppText>
          ) : null}
        </View>

        {load === "loading" ? (
          <PaceSpinner color={colors.text.secondary} style={styles.loader} />
        ) : load === "error" && !program ? (
          <View style={styles.block}>
            <AppText variant="body" color={colors.text.secondary}>
              {t("home.loadError")}
            </AppText>
            <Button
              label={t("common.retry")}
              kind="secondary"
              onPress={fetchProgram}
            />
          </View>
        ) : !hasPlan ? (
          <NoPlan
            title={
              planEnded
                ? t("home.planEndedTitle", { title: program!.title })
                : t("home.noPlanTitle")
            }
            body={planEnded ? t("home.planEndedBody") : t("home.noPlanBody")}
          />
        ) : (
          <>
            <View ref={statsRef} collapsable={false}>
              <WeekStrip
                days={days}
                selectedKey={selected.key}
                todayKey={todayKey}
                onSelect={setSelectedKey}
                celebrateKey={celebrateKey}
              />
            </View>

            <View ref={workoutRef} collapsable={false}>
              <DayCard
                key={selected.key}
                workout={selectedRun}
                status={selected.status}
                dateLabel={dayShort.format(selected.date)}
                isToday={isTodaySelected}
                pacerLine={pacerLine}
                replies={replies}
                onComplete={() => setSheetOpen(true)}
                onOpen={() => selectedRun && openWorkout(selectedRun)}
              />
            </View>

            <View style={styles.list}>
              {nextRun ? (
                <Row
                  icon="arrow.forward.circle.fill"
                  label={t("home.next")}
                  value={t("home.nextValue", {
                    day: weekdayLong.format(
                      fromDateKey(nextRun.scheduled_date),
                    ),
                    type: t(`workoutType.${nextRun.workout_type}`),
                    km: num.format(nextRun.planned_distance),
                  })}
                  onPress={() => openWorkout(nextRun)}
                />
              ) : null}
              <Row
                icon="flag.checkered"
                label={program!.title}
                value={t("home.planProgress", {
                  week: program!.current_week_calculated,
                  weeks: program!.duration_weeks,
                  done: program!.completed_workouts_count,
                  total: program!.total_workouts_count,
                })}
                progress={
                  program!.total_workouts_count
                    ? program!.completed_workouts_count /
                      program!.total_workouts_count
                    : 0
                }
                onPress={() =>
                  router.push({
                    pathname: "/(protected)/(tabs)/plans/plan_details",
                    params: { planId: program!.id },
                  })
                }
              />
              <View ref={progressLinkRef} collapsable={false}>
                <Row
                  icon="chart.bar.fill"
                  label={t("home.stats")}
                  value={t("home.totals", {
                    km: num.format(user?.total_distance ?? 0),
                    count: user?.total_workouts ?? 0,
                  })}
                  onPress={() => router.push("/progress")}
                  last
                />
              </View>
            </View>
          </>
        )}
      </ScrollView>

      <CompleteSheet
        workout={selectedRun}
        visible={sheetOpen}
        onClose={() => setSheetOpen(false)}
        onSubmit={submitResult}
      />

      {/* Durum çubuğunun arkası opak: kayan içerik saat ve pilin altında görünmez */}
      <View
        pointerEvents="none"
        style={[styles.statusBackdrop, { height: insets.top }]}
      />

      <HomeTour
        highlightRefs={{
          workout: workoutRef,
          progressLink: progressLinkRef,
          stats: statsRef,
        }}
      />
    </View>
  );
}

/** Başlık çubuğunun sağındaki seri hapı. Nötr: tip renkleriyle ve turuncuyla karışmaz. */
function StreakPill({ count }: { count: number }) {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const label = t("home.streak", { count });
  return (
    <View style={styles.streak} accessible accessibilityLabel={label}>
      <SymbolView name="flame.fill" size={13} tintColor={colors.text.primary} />
      <AppText
        variant="footnote"
        style={styles.bold}
        maxFontSizeMultiplier={1.3}
      >
        {label}
      </AppText>
    </View>
  );
}

/** Planı olmayan (ya da planı biten) koşucu: Pacer'la plan kurmanın üç adımı ve tek aksiyon. */
function NoPlan({ title, body }: { title: string; body: string }) {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const steps = [
    t("home.noPlanStep1"),
    t("home.noPlanStep2"),
    t("home.noPlanStep3"),
  ];
  return (
    <View style={styles.empty}>
      <PacerAvatar size={56} />
      <AppText variant="title2">{title}</AppText>
      <AppText variant="body" color={colors.text.secondary}>
        {body}
      </AppText>
      <View style={styles.steps}>
        {steps.map((s, i) => (
          <View key={i} style={styles.step}>
            <View style={styles.stepNum}>
              <AppText variant="footnote" style={styles.bold}>
                {i + 1}
              </AppText>
            </View>
            <AppText variant="callout" style={styles.flex}>
              {s}
            </AppText>
          </View>
        ))}
      </View>
      <Button
        label={t("home.noPlanCta")}
        icon="bubble.left.and.text.bubble.right.fill"
        onPress={() => router.navigate("/(protected)/(tabs)/plans")}
      />
    </View>
  );
}

/** Liste satırı: simge, etiket, değer, isteğe bağlı ilerleme çubuğu, chevron. */
function Row({
  icon,
  label,
  value,
  progress,
  onPress,
  last,
}: {
  icon: SFSymbol;
  label: string;
  value: string;
  progress?: number;
  onPress: () => void;
  last?: boolean;
}) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${value}`}
      style={({ pressed }) => [
        styles.row,
        last && styles.rowLast,
        pressed && styles.rowPressed,
      ]}
    >
      <SymbolView name={icon} size={20} tintColor={colors.text.primary} />
      <View style={styles.flex}>
        <AppText variant="headline">{label}</AppText>
        <AppText variant="subhead" color={colors.text.secondary}>
          {value}
        </AppText>
        {progress != null ? (
          <View style={styles.track}>
            <View
              style={[styles.fill, { width: `${Math.round(progress * 100)}%` }]}
            />
          </View>
        ) : null}
      </View>
      <SymbolView
        name="chevron.right"
        size={13}
        tintColor={colors.text.secondary}
        weight="semibold"
      />
    </Pressable>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: t.colors.background },
    content: {
      paddingHorizontal: t.layout.screenPadding,
      paddingBottom: t.space.xxl,
      gap: t.space.lg,
    },
    flex: { flex: 1 },
    // Başlık ve haftalık km alt başlığı tek grup: alt başlık başlığın açıklaması gibi okunur
    headerGroup: { gap: t.space.xxs },
    header: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      justifyContent: "space-between",
      columnGap: t.space.md,
      rowGap: t.space.sm,
    },
    title: { flexShrink: 0, maxWidth: "100%" },
    statusBackdrop: {
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
      backgroundColor: t.colors.background,
    },
    bold: { fontWeight: "700" },
    streak: {
      flexDirection: "row",
      alignItems: "center",
      gap: t.space.xs,
      paddingHorizontal: t.space.md,
      paddingVertical: t.space.xs,
      borderRadius: t.radius.pill,
      backgroundColor: t.colors.surfaceVariant,
    },
    loader: { marginTop: t.space.xxxl },
    block: { gap: t.space.md, marginTop: t.space.xl },
    empty: {
      gap: t.space.md,
      padding: t.space.xl,
      borderRadius: t.radius.xl,
      backgroundColor: t.colors.surface,
    },
    steps: { gap: t.space.md, marginVertical: t.space.sm },
    step: { flexDirection: "row", alignItems: "flex-start", gap: t.space.md },
    stepNum: {
      width: 24,
      height: 24,
      borderRadius: 12,
      backgroundColor: t.colors.surfaceVariant,
      alignItems: "center",
      justifyContent: "center",
    },
    list: {
      borderRadius: t.radius.lg,
      backgroundColor: t.colors.surface,
      overflow: "hidden",
    },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: t.space.md,
      paddingHorizontal: t.space.lg,
      paddingVertical: t.space.md,
      minHeight: t.layout.minTouch + t.space.md,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: t.colors.border,
    },
    rowLast: { borderBottomWidth: 0 },
    rowPressed: { backgroundColor: t.colors.surfaceVariant },
    track: {
      height: 6,
      borderRadius: t.radius.pill,
      backgroundColor: t.colors.surfaceVariant,
      marginTop: t.space.sm,
      overflow: "hidden",
    },
    fill: {
      height: "100%",
      borderRadius: t.radius.pill,
      backgroundColor: t.colors.text.primary,
    },
  });
