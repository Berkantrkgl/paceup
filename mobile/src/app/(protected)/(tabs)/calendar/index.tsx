// Takvim — yarışa kadar planın şekli: haftalık km çubukları ve altında planın tamamı tek takvimde
// (pazartesi–pazar haftalar); seçili günün önizlemesi sekme çubuğunun üstünde sabit durur.
// Kaçırılanlar başlıktaki rozetten kaydırılır.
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
import { PlanCalendar } from "@/components/calendar/PlanCalendar";
import {
  RescheduleSheet,
  type RescheduleResult,
} from "@/components/calendar/RescheduleSheet";
import { VolumeChart } from "@/components/calendar/VolumeChart";
import { CalendarTour } from "@/components/tour/CalendarTour";
import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { ScreenLoader } from "@/components/ui/ScreenLoader";
import { PacerAvatar } from "@/components/ui/PacerAvatar";
import { API_URL } from "@/constants/Config";
import { intlLocale } from "@/i18n";
import {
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
  // Seçili haftanın satırı (kaydırma içeriğinde) ve alttaki sabit önizleme kartının boyu
  const rowBox = useRef({ y: 0, h: 0 });
  const [previewH, setPreviewH] = useState(0);
  const previewHRef = useRef(0);
  // Takvimin kaydırma içeriğindeki yeri; önizlemenin yeri takvime göre gelir
  const calendarY = useRef(0);
  const revealPending = useRef(false);

  const todayKey = toDateKey(new Date());
  const [selectedKey, setSelectedKey] = useState(todayKey);

  // Bayrak bir süre açık kalır: önizleme yerine oturunca (onLayout) görünür alana kaydırılır
  const revealTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const revealWindow = theme.motion.duration.slow * 2;
  const requestReveal = useCallback(() => {
    revealPending.current = true;
    if (revealTimer.current) clearTimeout(revealTimer.current);
    revealTimer.current = setTimeout(() => {
      revealPending.current = false;
    }, revealWindow);
  }, [revealWindow]);

  // Bir günü seçer ve önizlemesini görünür alana getirir
  const showDay = useCallback(
    (key: string) => {
      requestReveal();
      setSelectedKey(key);
    },
    [requestReveal],
  );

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

  // Seçili hafta: seçili günün plan haftası; gün plan dışındaysa bu hafta (ya da ilk/son hafta).
  // Sondaki koşusuz haftalar çizilmediği için oraya düşen gün son haftaya bağlanır.
  const selectedWeek = useMemo(() => {
    if (!program || !weeks.length) return 0;
    const w =
      planWeekOf(program, selectedKey) ??
      currentWeek ??
      (selectedKey < program.start_date ? 1 : weeks.length);
    return Math.min(w, weeks.length);
  }, [program, weeks.length, selectedKey, currentWeek]);

  // Ekran açılınca bu haftanın satırı ve önizlemesi görünür alana gelir (sahibin kararı:
  // geç haftalarda başlık yukarıda kalsa da bu hafta önde olsun)
  useEffect(() => {
    if (load !== "ready") return;
    requestReveal();
    const id = requestAnimationFrame(revealPreview);
    return () => cancelAnimationFrame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load]);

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
  // Planın son koşusu takvimde bayrak taşır (bitiş tarihi koşusuz bir güne düşebilir)
  const finishKey = weeks.at(-1)?.runs.at(-1)?.scheduled_date ?? null;

  // --- Aksiyonlar ---
  const openWorkout = (w: Workout) =>
    router.push({
      pathname: "/(protected)/(tabs)/calendar/workout-detail",
      params: {
        workoutId: w.id,
        ...(missedIds.has(w.id) ? { canReschedule: "1" } : {}),
      },
    });

  const selectDay = (key: string) => {
    // Seçili güne ikinci dokunuş antrenmanı açar
    if (key === selectedKey && selectedRun) {
      openWorkout(selectedRun);
      return;
    }
    showDay(key);
  };

  const selectWeek = (n: number) => {
    const w = weeks[n - 1];
    if (!w) return;
    // Bu haftaysa bugün; değilse haftanın ilk koşusu (yoksa ilk günü)
    const target =
      todayKey >= w.startKey && todayKey <= w.endKey
        ? todayKey
        : (w.runs[0]?.scheduled_date ?? w.startKey);
    showDay(target);
  };

  // Seçili haftanın satırı görünür alanın dışındaysa oraya kaydırılır. Görünür alanın altı:
  // sekme çubuğu ve üstündeki sabit önizleme kartı. Bayrak bir süre açık kalır: kart sonradan
  // uzarsa (kaçan günün çipleri) onLayout yeniden kaydırır.
  const revealPreview = () => {
    if (!revealPending.current) return;
    const { y, h } = rowBox.current;
    if (!h) return;
    const top = y - theme.space.lg;
    const bottom = y + h + theme.space.lg;
    const covered = insets.bottom + previewHRef.current + theme.space.sm;
    const visibleTop = scrollY.current + insets.top;
    const visibleBottom = scrollY.current + viewportH.current - covered;
    if (top < visibleTop) {
      scrollRef.current?.scrollTo({
        y: Math.max(0, top - insets.top),
        animated: true,
      });
    } else if (bottom > visibleBottom) {
      scrollRef.current?.scrollTo({
        y: bottom - viewportH.current + covered,
        animated: true,
      });
    }
  };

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

  // İlk yükleme: uygulama genelindeki standart, ekranın ortasında büyük tavşan
  if (load === "loading") return <ScreenLoader />;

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
            // Son satır sabit önizleme kartının da altında kalmasın
            paddingBottom: insets.bottom + previewH + theme.space.xl,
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

        {load === "error" && !program ? (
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

            <View
              ref={gridRef}
              collapsable={false}
              onLayout={(e) => (calendarY.current = e.nativeEvent.layout.y)}
            >
              <PlanCalendar
                weeks={weeks}
                byDate={byDate}
                todayKey={todayKey}
                selectedKey={selectedKey}
                selectedWeek={selectedWeek}
                finishKey={finishKey}
                inPlan={inPlan}
                onSelect={selectDay}
                onSelectedRowLayout={(y, h) => {
                  rowBox.current = { y: calendarY.current + y, h };
                  revealPreview();
                }}
              />
            </View>
          </>
        )}
      </ScrollView>

      {/* Seçili günün önizlemesi sekme çubuğunun üstünde sabit: takvim kesintisiz akar */}
      {load === "ready" && hasPlan ? (
        <View
          style={[
            styles.previewDock,
            { bottom: insets.bottom + theme.space.sm },
          ]}
          onLayout={(e) => {
            const h = e.nativeEvent.layout.height;
            previewHRef.current = h;
            setPreviewH(h);
            revealPreview();
          }}
        >
          <DayPreview
            dateKey={selectedKey}
            run={selectedRun}
            status={selectedRun ? displayStatus(selectedRun, todayKey) : "rest"}
            isToday={selectedKey === todayKey}
            inPlan={inPlan(selectedKey)}
            daysToStart={Math.max(
              0,
              daysBetween(selectedKey, program!.start_date),
            )}
            canReschedule={!!selectedRun && missedIds.has(selectedRun.id)}
            onOpen={() => selectedRun && openWorkout(selectedRun)}
            onReschedule={() => setSheetOpen(true)}
            onMakeUp={() => selectedRun && askMakeUp(selectedRun)}
          />
        </View>
      ) : null}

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
    // Önizleme kartı içeriğin üstünde durur: kenarı ince bir çizgiyle zeminden ayrılır (gölge yok)
    previewDock: {
      position: "absolute",
      left: t.layout.screenPadding,
      right: t.layout.screenPadding,
      borderRadius: t.radius.lg,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: t.colors.borderStrong,
      overflow: "hidden",
    },
    statusBackdrop: {
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
      backgroundColor: t.colors.background,
    },
    block: { gap: t.space.md, marginTop: t.space.xl },
    empty: {
      gap: t.space.md,
      padding: t.space.xl,
      borderRadius: t.radius.xl,
      backgroundColor: t.colors.surface,
    },
  });
