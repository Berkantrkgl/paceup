// Takvim — yarışa kadar planın şekli: haftalık km çubukları takvimi sürer, altında ayın
// renkli gün kutuları ve seçili günün önizlemesi. Kaçırılanlar başlıktaki rozetten kaydırılır.
// Yön sözleşmesi .impeccable/surfaces/ altında.

import {
  router,
  useFocusEffect,
  useLocalSearchParams,
  useNavigation,
} from "expo-router";
import { SymbolView } from "expo-symbols";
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

import { DayPreview } from "@/components/calendar/DayPreview";
import { MonthGrid } from "@/components/calendar/MonthGrid";
import {
  RescheduleSheet,
  type RescheduleResult,
} from "@/components/calendar/RescheduleSheet";
import { VolumeChart } from "@/components/calendar/VolumeChart";
import { CalendarTour } from "@/components/tour/CalendarTour";
import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { PaceSpinner } from "@/components/ui/PaceSpinner";
import { PacerAvatar } from "@/components/ui/PacerAvatar";
import { API_URL } from "@/constants/Config";
import { intlLocale } from "@/i18n";
import {
  addDays,
  daysBetween,
  isRun,
  planWeekOf,
  planWeeks,
  rescheduleDays,
  trailingMissed,
} from "@/lib/plan";
import {
  displayStatus,
  fromDateKey,
  toDateKey,
  type Program,
  type Workout,
} from "@/lib/workouts";
import { useTheme } from "@/theme/ThemeContext";
import type { Theme } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/useThemedStyles";
import { AuthContext } from "@/utils/authContext";

type Load = "loading" | "ready" | "error";
const DATE_PARAM = /^\d{4}-\d{2}-\d{2}$/;

export default function CalendarScreen() {
  const { t } = useTranslation();
  const { colors, theme } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const { user, getValidToken, refreshUserData } = useContext(AuthContext);

  const [program, setProgram] = useState<Program | null>(null);
  const [workouts, setWorkouts] = useState<Workout[]>([]);
  const [load, setLoad] = useState<Load>("loading");
  const [refreshing, setRefreshing] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);

  // Tur vurguları (CalendarTour)
  const chartRef = useRef<View>(null);
  const gridRef = useRef<View>(null);

  // Seçilen günün özeti ekranın altında kalırsa görünür yere kaydırılır
  const scrollRef = useRef<ScrollView>(null);
  const scrollY = useRef(0);
  const viewportH = useRef(0);
  const previewBox = useRef({ y: 0, h: 0 });
  const revealPending = useRef(false);

  const todayKey = toDateKey(new Date());
  const [selectedKey, setSelectedKey] = useState(todayKey);
  const [cursor, setCursor] = useState(() => {
    const d = new Date();
    return { year: d.getFullYear(), month: d.getMonth() };
  });

  const showDay = useCallback((key: string) => {
    const d = fromDateKey(key);
    setSelectedKey(key);
    setCursor({ year: d.getFullYear(), month: d.getMonth() });
  }, []);

  // paceup:///calendar?day=YYYY-MM-DD — bildirim ya da bağlantı bir günü açabilir
  // ?reschedule=<zaman> — detaydaki "Kaydır" buraya döner ve erteleme sheet'ini açtırır
  const { day, reschedule: rescheduleParam } = useLocalSearchParams<{
    day?: string;
    reschedule?: string;
  }>();
  useEffect(() => {
    if (day && DATE_PARAM.test(day)) showDay(day);
  }, [day, showDay]);
  useEffect(() => {
    if (rescheduleParam) setSheetOpen(true);
  }, [rescheduleParam]);

  // Sekmeye yeniden dokunmak bugüne döner
  useEffect(() => {
    const parent = navigation.getParent();
    if (!parent) return;
    return (parent as any).addListener("tabPress", () =>
      showDay(toDateKey(new Date())),
    );
  }, [navigation, showDay]);

  // --- Veri ---
  // /workouts/ geçmiş günleri sunucuda "missed" yapar; program bilgisi (başlangıç, bitiş) /programs/'tan.
  const fetchAll = useCallback(async () => {
    try {
      const token = await getValidToken();
      if (!token) throw new Error("no token");
      const headers = { Authorization: `Bearer ${token}` };
      const [pRes, wRes] = await Promise.all([
        fetch(`${API_URL}/programs/`, { headers }),
        fetch(`${API_URL}/workouts/?only_active=true`, { headers }),
      ]);
      if (!pRes.ok || !wRes.ok) throw new Error("HTTP");
      const pJson = await pRes.json();
      const wJson = await wRes.json();
      const list: Program[] = Array.isArray(pJson)
        ? pJson
        : (pJson.results ?? []);
      const active = list.find((p) => p.status === "active") ?? null;
      const all: Workout[] = Array.isArray(wJson)
        ? wJson
        : (wJson.results ?? []);
      setProgram(active);
      setWorkouts(active ? all.filter((w) => w.program === active.id) : []);
      setLoad("ready");
    } catch {
      setLoad((prev) => (prev === "ready" ? prev : "error"));
    }
  }, [getValidToken]);

  useFocusEffect(
    useCallback(() => {
      fetchAll();
    }, [fetchAll]),
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.all([fetchAll(), refreshUserData()]);
    } finally {
      setRefreshing(false);
    }
  }, [fetchAll, refreshUserData]);

  // --- Türetilmiş ---
  const byDate = useMemo(() => {
    const map = new Map<string, Workout>();
    for (const w of workouts) {
      const prev = map.get(w.scheduled_date);
      if (!prev || prev.workout_type === "rest") map.set(w.scheduled_date, w);
    }
    return map;
  }, [workouts]);

  const hasPlan = !!program && program.end_date >= todayKey;
  const weeks = useMemo(
    () => (program ? planWeeks(program, workouts, todayKey) : []),
    [program, workouts, todayKey],
  );
  const currentWeek = program ? planWeekOf(program, todayKey) : null;
  const missed = useMemo(
    () => trailingMissed(workouts, todayKey),
    [workouts, todayKey],
  );
  const missedIds = useMemo(() => new Set(missed.map((w) => w.id)), [missed]);

  // Seçili hafta: seçili günün plan haftası; gün plan dışındaysa bu hafta (ya da ilk/son hafta)
  const selectedWeek = useMemo(() => {
    if (!program || !weeks.length) return 0;
    const w = planWeekOf(program, selectedKey);
    if (w) return w;
    if (currentWeek) return currentWeek;
    return selectedKey < program.start_date ? 1 : weeks.length;
  }, [program, weeks.length, selectedKey, currentWeek]);

  const bandKeys = useMemo(() => {
    const set = new Set<string>();
    const w = weeks[selectedWeek - 1];
    if (!w) return set;
    for (let k = w.startKey; k <= w.endKey; k = addDays(k, 1)) set.add(k);
    return set;
  }, [weeks, selectedWeek]);

  useEffect(() => {
    // onLayout yalnızca boyut/konum değişince gelir; aynı boydaki önizleme için de bak
    const id = requestAnimationFrame(revealPreview);
    return () => cancelAnimationFrame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedKey]);

  const inPlan = useCallback(
    (key: string) =>
      !!program && key >= program.start_date && key <= program.end_date,
    [program],
  );

  const selectedWorkout = byDate.get(selectedKey) ?? null;
  const selectedRun = isRun(selectedWorkout) ? selectedWorkout : null;
  const daysLeft = program ? daysBetween(todayKey, program.end_date) : 0;

  // --- Aksiyonlar ---
  const openWorkout = (w: Workout) =>
    router.push({
      pathname: "/(protected)/(tabs)/calendar/workout-detail",
      params: {
        workoutId: w.id,
        ...(missedIds.has(w.id) ? { canReschedule: "1" } : {}),
      },
    });

  const revealTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestReveal = () => {
    revealPending.current = true;
    if (revealTimer.current) clearTimeout(revealTimer.current);
    revealTimer.current = setTimeout(() => {
      revealPending.current = false;
    }, theme.motion.duration.slow * 2);
  };

  const selectDay = (key: string) => {
    // Seçili güne ikinci dokunuş antrenmanı açar
    if (key === selectedKey && selectedRun) {
      openWorkout(selectedRun);
      return;
    }
    requestReveal();
    setSelectedKey(key);
  };

  const selectWeek = (n: number) => {
    const w = weeks[n - 1];
    if (!w) return;
    // Bu haftaysa bugün; değilse haftanın ilk koşusu (yoksa ilk günü)
    const target =
      todayKey >= w.startKey && todayKey <= w.endKey
        ? todayKey
        : (w.runs[0]?.scheduled_date ?? w.startKey);
    requestReveal();
    showDay(target);
  };

  // Bayrak bir süre açık kalır: önizleme sonradan uzarsa (kaçan günün çipleri) onLayout yeniden kaydırır
  const revealPreview = () => {
    if (!revealPending.current) return;
    const { y, h } = previewBox.current;
    const bottom = y + h + theme.space.lg;
    const visibleBottom = scrollY.current + viewportH.current;
    if (h && bottom > visibleBottom) {
      scrollRef.current?.scrollTo({
        y: bottom - viewportH.current,
        animated: true,
      });
    }
  };

  const moveMonth = (delta: 1 | -1) =>
    setCursor((c) => {
      const d = new Date(c.year, c.month + delta, 1);
      return { year: d.getFullYear(), month: d.getMonth() };
    });

  const askMakeUp = (w: Workout) =>
    router.navigate({
      pathname: "/(protected)/(tabs)/plans",
      params: {
        prefill: t("pacerPrompts.makeUp", {
          day: new Intl.DateTimeFormat(intlLocale(), {
            weekday: "long",
          }).format(fromDateKey(w.scheduled_date)),
          title: w.title,
        }),
      },
    });

  const reschedule = async (startKey: string): Promise<RescheduleResult> => {
    if (!program) return { ok: false, message: t("reschedule.error") };
    try {
      const token = await getValidToken();
      if (!token) throw new Error("no token");
      const res = await fetch(`${API_URL}/programs/${program.id}/reschedule/`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ start_date: startKey }),
      });
      if (res.status === 403) {
        const data = await res.json().catch(() => ({}));
        return { ok: false, message: data.error || t("reschedule.limit") };
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setSheetOpen(false);
      showDay(startKey);
      await Promise.all([fetchAll(), refreshUserData()]);
      return { ok: true };
    } catch {
      return { ok: false, message: t("reschedule.error") };
    }
  };

  // --- Görünüm ---
  const subtitle = !hasPlan
    ? null
    : daysLeft > 0
      ? t("calendar.subtitle", { title: program!.title, count: daysLeft })
      : t("calendar.subtitleLastDay", { title: program!.title });

  return (
    <View style={styles.screen}>
      <ScrollView
        ref={scrollRef}
        onLayout={(e) => (viewportH.current = e.nativeEvent.layout.height)}
        onScroll={(e) => (scrollY.current = e.nativeEvent.contentOffset.y)}
        scrollEventThrottle={64}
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
        <View style={styles.headerGroup}>
          <View style={styles.header}>
            <AppText
              variant="largeTitle"
              accessibilityRole="header"
              style={styles.title}
            >
              {t("calendar.title")}
            </AppText>
            {hasPlan && missed.length ? (
              <MissedPill
                count={missed.length}
                onPress={() => setSheetOpen(true)}
              />
            ) : null}
          </View>
          {subtitle ? (
            <AppText variant="subhead" color={colors.text.secondary}>
              {subtitle}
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
              onPress={fetchAll}
            />
          </View>
        ) : !hasPlan ? (
          <View style={styles.empty}>
            <PacerAvatar size={56} />
            <AppText variant="title2">{t("calendar.noPlanTitle")}</AppText>
            <AppText variant="body" color={colors.text.secondary}>
              {t("calendar.noPlanBody")}
            </AppText>
            <Button
              label={t("home.noPlanCta")}
              icon="bubble.left.and.text.bubble.right.fill"
              onPress={() => router.navigate("/(protected)/(tabs)/plans")}
            />
          </View>
        ) : (
          <>
            <View ref={chartRef} collapsable={false}>
              <VolumeChart
                weeks={weeks}
                selectedWeek={selectedWeek}
                currentWeek={currentWeek}
                endKey={program!.end_date}
                onSelect={selectWeek}
              />
            </View>

            <View ref={gridRef} collapsable={false}>
              <MonthGrid
                year={cursor.year}
                month={cursor.month}
                byDate={byDate}
                todayKey={todayKey}
                selectedKey={selectedKey}
                bandKeys={bandKeys}
                endKey={program!.end_date}
                inPlan={inPlan}
                onSelect={selectDay}
                onPrev={() => moveMonth(-1)}
                onNext={() => moveMonth(1)}
              />
            </View>

            <View
              collapsable={false}
              onLayout={(e) => {
                const { y, height } = e.nativeEvent.layout;
                previewBox.current = { y, h: height };
                revealPreview();
              }}
            >
              <DayPreview
                dateKey={selectedKey}
                run={selectedRun}
                status={
                  selectedRun ? displayStatus(selectedRun, todayKey) : "rest"
                }
                isToday={selectedKey === todayKey}
                inPlan={inPlan(selectedKey)}
                canReschedule={!!selectedRun && missedIds.has(selectedRun.id)}
                onOpen={() => selectedRun && openWorkout(selectedRun)}
                onReschedule={() => setSheetOpen(true)}
                onMakeUp={() => selectedRun && askMakeUp(selectedRun)}
              />
            </View>
          </>
        )}
      </ScrollView>

      <RescheduleSheet
        visible={sheetOpen}
        missed={missed}
        workouts={workouts}
        days={rescheduleDays(workouts, todayKey)}
        endKey={program?.end_date ?? todayKey}
        remaining={user && !user.is_premium ? user.remaining_reschedules : null}
        todayKey={todayKey}
        onClose={() => setSheetOpen(false)}
        onConfirm={reschedule}
      />

      {/* Durum çubuğunun arkası opak: kayan içerik saat ve pilin altında görünmez */}
      <View
        pointerEvents="none"
        style={[styles.statusBackdrop, { height: insets.top }]}
      />

      <CalendarTour highlightRefs={{ slider: chartRef, calendar: gridRef }} />
    </View>
  );
}

/** Başlığın sağında kaçırılanlar rozeti: ekran araya girmez, koşucu isterse kaydırır. */
function MissedPill({
  count,
  onPress,
}: {
  count: number;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={t("calendar.missedA11y", { count })}
      hitSlop={6}
      style={({ pressed }) => [styles.pill, pressed && styles.pillPressed]}
    >
      <SymbolView
        name="xmark.circle.fill"
        size={14}
        tintColor={colors.danger}
      />
      <AppText
        variant="footnote"
        style={styles.bold}
        maxFontSizeMultiplier={1.3}
      >
        {t("calendar.missed", { count })}
      </AppText>
      <SymbolView
        name="chevron.right"
        size={10}
        tintColor={colors.text.secondary}
        weight="bold"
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
    bold: { fontWeight: "700" },
    pill: {
      flexDirection: "row",
      alignItems: "center",
      gap: t.space.xs,
      paddingHorizontal: t.space.md,
      paddingVertical: t.space.xs + t.space.xxs,
      borderRadius: t.radius.pill,
      backgroundColor: t.colors.surfaceVariant,
    },
    pillPressed: { backgroundColor: t.colors.borderStrong },
    statusBackdrop: {
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
      backgroundColor: t.colors.background,
    },
    loader: { marginTop: t.space.xxxl },
    block: { gap: t.space.md, marginTop: t.space.xl },
    empty: {
      gap: t.space.md,
      padding: t.space.xl,
      borderRadius: t.radius.xl,
      backgroundColor: t.colors.surface,
    },
  });
