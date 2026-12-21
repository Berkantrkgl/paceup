// Plan detayı: geçmiş bir planın ne olduğu ve onunla ne yapıldığı; sonra yeniden başlat.
// Özet (rakamlar, koşu tipleri, haftalık şekil) | Haftalar (çubuklar + açılan hafta satırları).

import SegmentedControl from "@react-native-segmented-control/segmented-control";
import { SymbolView } from "expo-symbols";
import { router, useLocalSearchParams } from "expo-router";
import React, {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Alert,
  LayoutAnimation,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";

import { VolumeChart } from "@/components/calendar/VolumeChart";
import { DayMark } from "@/components/home/WeekStrip";
import { PlanBars } from "@/components/plans/PlanBars";
import { planDates } from "@/components/plans/PlanCard";
import { RestartSheet } from "@/components/plans/RestartSheet";
import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { PaceSpinner } from "@/components/ui/PaceSpinner";
import { WORKOUT_SYMBOL } from "@/components/ui/WorkoutTypeMark";
import { API_URL } from "@/constants/Config";
import { intlLocale } from "@/i18n";
import {
  formatDateRange,
  isRun,
  planWeekOf,
  planWeeks,
  type PlanWeek,
} from "@/lib/plan";
import {
  displayStatus,
  fromDateKey,
  toDateKey,
  type Program,
} from "@/lib/workouts";
import { useTheme } from "@/theme/ThemeContext";
import {
  opacity,
  withAlpha,
  type Theme,
  type WorkoutType,
} from "@/theme/tokens";
import { useThemedStyles } from "@/theme/useThemedStyles";
import { AuthContext } from "@/utils/authContext";

const RUN_TYPES: WorkoutType[] = ["easy", "tempo", "interval", "long"];

/**
 * Antrenman başlığı tip adını tekrar ediyorsa ("Tempo", "Hız", "Hafif Koşu") gösterilmez;
 * "Eşik Temposu", "6×800" gibi bilgi taşıyan başlıklar kalır. TR ve EN adlar.
 */
const TYPE_WORDS: Record<WorkoutType, string[]> = {
  easy: ["hafif", "hafif koşu", "kolay", "kolay koşu", "easy", "easy run"],
  tempo: ["tempo", "tempo koşusu", "tempo run"],
  interval: ["interval", "intervals", "hız", "hız antrenmanı", "speed"],
  long: ["uzun", "uzun koşu", "long", "long run"],
  rest: ["dinlenme", "rest"],
};
function titleAddsInfo(title: string | undefined, type: WorkoutType): boolean {
  if (!title) return false;
  const norm = title.trim().toLocaleLowerCase("tr");
  return !TYPE_WORDS[type]?.includes(norm);
}
type ViewMode = "summary" | "weeks";

export default function PlanDetailsScreen() {
  // Derin bağlantı: ?view=weeks&week=3 bir haftayı açık getirir, ?restart=1 sayfayı açar
  const params = useLocalSearchParams<{
    planId: string;
    activeTitle?: string;
    view?: string;
    week?: string;
    restart?: string;
  }>();
  const { planId, activeTitle } = params;
  const { t } = useTranslation();
  const { getValidToken } = useContext(AuthContext);
  const { colors, isDark, theme } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const reducedMotion = useReducedMotion();
  // Sekme içinde: alt boşluk = sekme çubuğu + ev göstergesi (TabSafeArea)
  const insets = useSafeAreaInsets();

  const [plan, setPlan] = useState<Program | null>(null);
  const [load, setLoad] = useState<"loading" | "ready" | "error">("loading");
  const [view, setView] = useState<ViewMode>(
    params.view === "weeks" ? "weeks" : "summary",
  );
  const [openWeek, setOpenWeek] = useState<number | null>(
    params.week ? Number(params.week) || null : null,
  );
  const [restarting, setRestarting] = useState(params.restart === "1");

  const todayKey = toDateKey(new Date());
  const num = new Intl.NumberFormat(intlLocale(), { maximumFractionDigits: 0 });
  // Tek koşunun mesafesi yeniden başlat sayfasıyla aynı: bir ondalık ("2,8 km")
  const runKm = new Intl.NumberFormat(intlLocale(), {
    maximumFractionDigits: 1,
  });

  const fetchPlan = useCallback(async () => {
    setLoad("loading");
    try {
      const token = await getValidToken();
      if (!token || !planId) throw new Error("token");
      const res = await fetch(`${API_URL}/programs/${planId}/`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error(String(res.status));
      setPlan(await res.json());
      setLoad("ready");
    } catch {
      setLoad("error");
    }
  }, [getValidToken, planId]);

  useEffect(() => {
    fetchPlan();
  }, [fetchPlan]);

  // Sonda koşusu olmayan hafta çizilmez (Planlama kartıyla aynı)
  const weeks = useMemo<PlanWeek[]>(() => {
    if (!plan) return [];
    const all = planWeeks(plan, plan.workouts ?? [], todayKey);
    let end = all.length;
    while (end > 1 && all[end - 1].plannedKm === 0) end--;
    return all.slice(0, end);
  }, [plan, todayKey]);

  const runs = useMemo(
    () => (plan?.workouts ?? []).filter((w) => isRun(w)),
    [plan],
  );
  const isDone = (w: (typeof runs)[number]) =>
    displayStatus(w, todayKey) === "completed";
  const doneKm = weeks.reduce((s, w) => s + w.doneKm, 0);
  const plannedKm = weeks.reduce((s, w) => s + w.plannedKm, 0);
  const doneRuns = runs.filter(isDone).length;
  const notStarted = !!plan && todayKey < plan.start_date;
  // Aktif planda bu hafta çubuklarda çerçeveli (Takvim'deki gibi)
  const currentWeek =
    plan?.status === "active" ? planWeekOf(plan, todayKey) : null;

  // Açılan hafta sabit düğmenin altında kalmasın: satırı düzene oturunca üste kaydırılır
  const scrollRef = useRef<ScrollView>(null);
  const groupY = useRef(0);
  const scrollToWeek = useRef<number | null>(
    params.week ? Number(params.week) || null : null,
  );

  const toggleWeek = (n: number) => {
    if (!reducedMotion) {
      LayoutAnimation.configureNext(
        LayoutAnimation.create(
          theme.motion.duration.base,
          LayoutAnimation.Types.easeOut,
          LayoutAnimation.Properties.opacity,
        ),
      );
    }
    setOpenWeek((w) => {
      const next = w === n ? null : n;
      scrollToWeek.current = next;
      return next;
    });
  };

  const deletePlan = () => {
    if (!plan) return;
    Alert.alert(
      t("plans.delete"),
      t("plans.deleteConfirm", { title: plan.title }),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("plans.delete"),
          style: "destructive",
          onPress: async () => {
            try {
              const token = await getValidToken();
              if (!token) throw new Error("token");
              const res = await fetch(`${API_URL}/programs/${plan.id}/`, {
                method: "DELETE",
                headers: { Authorization: `Bearer ${token}` },
              });
              if (!res.ok) throw new Error(String(res.status));
              router.back();
            } catch {
              Alert.alert(t("plans.actionError"));
            }
          },
        },
      ],
    );
  };

  // ─── Durumlar ────────────────────────────────────────────
  if (load !== "ready" || !plan) {
    return (
      <View style={[styles.screen, styles.center]}>
        {load === "error" ? (
          <View style={styles.errorBox}>
            <AppText variant="subhead" color={colors.text.secondary}>
              {t("planDetail.loadError")}
            </AppText>
            <Chip label={t("common.retry")} onPress={fetchPlan} />
          </View>
        ) : (
          <PaceSpinner size="large" color={colors.text.secondary} />
        )}
      </View>
    );
  }

  const status =
    plan.status === "completed"
      ? t("plans.completedTag")
      : plan.status === "active"
        ? t("planDetail.activeStatus")
        : t("plans.archivedTag");

  // ─── Özet ────────────────────────────────────────────────
  const summary = (
    <>
      <View style={styles.numerals}>
        {(notStarted
          ? // Başlamamış planda sıfırlar değil, plan: km, koşu, hafta (Planlama kartıyla aynı)
            [
              { value: num.format(plannedKm), label: t("plans.kmPlanned") },
              { value: num.format(runs.length), label: t("planDetail.runs") },
              { value: num.format(weeks.length), label: t("plans.weeksUnit") },
            ]
          : [
              { value: num.format(doneKm), label: t("planDetail.kmRun") },
              {
                value: t("planDetail.runsValue", {
                  done: num.format(doneRuns),
                  total: num.format(runs.length),
                }),
                label: t("planDetail.runs"),
              },
              {
                // Yanındaki x/y ile aynı kaynaktan; "%91" (TR) / "91%" (EN)
                value: new Intl.NumberFormat(intlLocale(), {
                  style: "percent",
                  maximumFractionDigits: 0,
                }).format(runs.length ? doneRuns / runs.length : 0),
                label: t("planDetail.percent"),
              },
            ]
        ).map((s) => (
          <View key={s.label} style={styles.numeral}>
            <AppText variant="title1" style={styles.heavy}>
              {s.value}
            </AppText>
            <AppText variant="footnote" color={colors.text.secondary}>
              {s.label}
            </AppText>
          </View>
        ))}
      </View>

      <View style={styles.group}>
        {RUN_TYPES.filter((type) =>
          runs.some((w) => w.workout_type === type),
        ).map((type, i) => {
          const ofType = runs.filter((w) => w.workout_type === type);
          const c = colors.workout[type];
          const km = ofType.reduce((s, w) => s + (w.planned_distance || 0), 0);
          const done = ofType.filter(isDone).length;
          return (
            <View
              key={type}
              style={[styles.typeRow, i > 0 && styles.separated]}
              accessible
              accessibilityLabel={t("planDetail.typeA11y", {
                type: t(`workoutType.${type}`),
                done,
                total: ofType.length,
                km: num.format(km),
              })}
            >
              <View
                style={[
                  styles.typeDisc,
                  { backgroundColor: withAlpha(c, opacity.tag) },
                ]}
              >
                <SymbolView
                  name={WORKOUT_SYMBOL[type]}
                  size={15}
                  weight="bold"
                  tintColor={c}
                />
              </View>
              <AppText variant="body" style={styles.grow}>
                {t(`workoutType.${type}`)}
              </AppText>
              <AppText variant="headline" style={styles.heavy}>
                {notStarted
                  ? num.format(ofType.length)
                  : t("planDetail.runsValue", { done, total: ofType.length })}
              </AppText>
              <AppText
                variant="subhead"
                color={colors.text.secondary}
                style={styles.typeKm}
              >
                {t("planDetail.runKm", { km: num.format(km) })}
              </AppText>
            </View>
          );
        })}
      </View>

      <View style={styles.card}>
        <View style={styles.cardHead}>
          <AppText variant="headline">{t("planDetail.weeklyKm")}</AppText>
          <AppText
            variant="subhead"
            color={colors.text.secondary}
            style={styles.tabular}
          >
            {t("planDetail.kmValue", {
              done: num.format(doneKm),
              planned: num.format(plannedKm),
            })}
          </AppText>
        </View>
        <PlanBars weeks={weeks} currentWeek={currentWeek} />
      </View>
    </>
  );

  // ─── Haftalar ────────────────────────────────────────────
  const shortRange = (w: PlanWeek) =>
    formatDateRange(intlLocale(), w.startKey, w.endKey);

  const weekList = (
    <>
      <VolumeChart
        weeks={weeks}
        selectedWeek={openWeek ?? 0}
        currentWeek={currentWeek}
        endKey={plan.end_date}
        onSelect={(n) => {
          if (openWeek !== n) toggleWeek(n);
        }}
      />
      <View
        style={styles.group}
        onLayout={(e) => {
          groupY.current = e.nativeEvent.layout.y;
        }}
      >
        {weeks.map((w, i) => {
          const open = openWeek === w.index;
          const doneHere = w.runs.filter(isDone).length;
          return (
            <View
              key={w.index}
              style={i > 0 ? styles.separated : null}
              onLayout={(e) => {
                if (scrollToWeek.current !== w.index || !open) return;
                scrollToWeek.current = null;
                scrollRef.current?.scrollTo({
                  y: Math.max(
                    0,
                    groupY.current + e.nativeEvent.layout.y - theme.space.lg,
                  ),
                  animated: !reducedMotion,
                });
              }}
            >
              <Pressable
                onPress={() => toggleWeek(w.index)}
                accessibilityRole="button"
                accessibilityState={{ expanded: open }}
                accessibilityHint={
                  open
                    ? t("planDetail.weekA11yClose")
                    : t("planDetail.weekA11yOpen")
                }
                style={({ pressed }) => [
                  styles.weekRow,
                  (pressed || open) && styles.rowOn,
                ]}
              >
                <View style={styles.grow}>
                  <AppText variant="headline">
                    {t("planDetail.weekTitle", { n: w.index })}
                  </AppText>
                  <AppText variant="subhead" color={colors.text.secondary}>
                    {t("planDetail.weekMeta", {
                      dates: shortRange(w),
                      count: w.runs.length,
                    })}
                  </AppText>
                </View>
                <View style={styles.weekRight}>
                  <AppText variant="headline" style={styles.heavy}>
                    {t("planDetail.runKm", { km: num.format(w.plannedKm) })}
                  </AppText>
                  <AppText
                    variant="footnote"
                    color={colors.text.secondary}
                    style={styles.tabular}
                  >
                    {t("planDetail.runsValue", {
                      done: doneHere,
                      total: w.runs.length,
                    })}
                  </AppText>
                </View>
                <SymbolView
                  name={open ? "chevron.up" : "chevron.down"}
                  size={14}
                  weight="semibold"
                  tintColor={colors.text.secondary}
                />
              </Pressable>
              {open
                ? w.runs.map((r) => (
                    <View key={r.id} style={styles.runRow}>
                      <DayMark
                        day={{
                          key: r.scheduled_date,
                          date: fromDateKey(r.scheduled_date),
                          workout: r,
                          status: displayStatus(r, todayKey),
                        }}
                      />
                      <View style={styles.grow}>
                        <AppText variant="body">
                          {t(`workoutType.${r.workout_type}`)}
                        </AppText>
                        <AppText
                          variant="footnote"
                          color={colors.text.secondary}
                        >
                          {[
                            new Intl.DateTimeFormat(intlLocale(), {
                              weekday: "long",
                              day: "numeric",
                              month: "short",
                            }).format(fromDateKey(r.scheduled_date)),
                            // Sunucudaki başlık yalnızca tipin adı ya da eş anlamlısıysa yazılmaz
                            titleAddsInfo(r.title, r.workout_type)
                              ? r.title
                              : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </AppText>
                      </View>
                      <AppText
                        variant="subhead"
                        color={colors.text.secondary}
                        style={styles.tabular}
                      >
                        {t("planDetail.runKm", {
                          km: runKm.format(r.planned_distance || 0),
                        })}
                      </AppText>
                    </View>
                  ))
                : null}
            </View>
          );
        })}
      </View>
    </>
  );

  return (
    <View style={styles.screen}>
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={[
          styles.content,
          // Sabit düğmenin altında kalmasın
          { paddingBottom: theme.layout.minTouch * 3 + insets.bottom },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.titleGroup}>
          <AppText variant="title1" accessibilityRole="header">
            {plan.title}
          </AppText>
          <AppText variant="subhead" color={colors.text.secondary}>
            {t("planDetail.meta", {
              dates: planDates(plan, true),
              weeks: weeks.length,
              status,
            })}
          </AppText>
        </View>

        <SegmentedControl
          values={[t("planDetail.summary"), t("planDetail.weeks")]}
          selectedIndex={view === "summary" ? 0 : 1}
          onChange={(e) =>
            setView(
              e.nativeEvent.selectedSegmentIndex === 0 ? "summary" : "weeks",
            )
          }
          appearance={isDark ? "dark" : "light"}
        />

        {view === "summary" ? summary : weekList}

        {/* Silmek ekranın amacı değil: dolu düğme değil, kırmızı metin satırı */}
        <Pressable
          onPress={deletePlan}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.delete,
            pressed && styles.deletePressed,
          ]}
        >
          <SymbolView name="trash" size={14} tintColor={colors.danger} />
          <AppText variant="subhead" color={colors.danger}>
            {t("planDetail.delete")}
          </AppText>
        </Pressable>
      </ScrollView>

      {plan.status !== "active" ? (
        <View
          style={[
            styles.footer,
            { paddingBottom: theme.space.md + insets.bottom },
          ]}
        >
          <Button
            label={t("planDetail.restart")}
            icon="arrow.clockwise"
            onPress={() => setRestarting(true)}
          />
        </View>
      ) : null}

      <RestartSheet
        visible={restarting}
        program={plan}
        activeTitle={activeTitle || undefined}
        onClose={() => setRestarting(false)}
        onDone={() => {
          setRestarting(false);
          // Yeni aktif planın evi Takvim: oraya gidilir; Planlama yığını detaydan geri döner
          router.back();
          router.navigate("/(protected)/(tabs)/calendar");
        }}
      />
    </View>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: t.colors.background },
    center: { alignItems: "center", justifyContent: "center" },
    errorBox: { alignItems: "center", gap: t.space.md },
    content: {
      paddingHorizontal: t.layout.screenPadding,
      paddingTop: t.space.sm,
      gap: t.space.lg,
    },
    titleGroup: { gap: t.space.xxs },
    grow: { flex: 1 },
    heavy: { fontWeight: "800", fontVariant: ["tabular-nums"] },
    tabular: { fontVariant: ["tabular-nums"] },
    numerals: {
      flexDirection: "row",
      flexWrap: "wrap",
      columnGap: t.space.xl,
      rowGap: t.space.md,
    },
    numeral: { gap: t.space.xxs },
    group: {
      backgroundColor: t.colors.surface,
      borderRadius: t.radius.lg,
      overflow: "hidden",
    },
    separated: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: t.colors.border,
    },
    typeRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: t.space.md,
      minHeight: 56,
      paddingHorizontal: t.space.lg,
      paddingVertical: t.space.sm,
    },
    typeDisc: {
      width: t.layout.roundControl,
      height: t.layout.roundControl,
      borderRadius: t.layout.roundControl / 2,
      alignItems: "center",
      justifyContent: "center",
    },
    typeKm: {
      minWidth: t.space.xxxl + t.space.lg,
      textAlign: "right",
      fontVariant: ["tabular-nums"],
    },
    card: {
      backgroundColor: t.colors.surface,
      borderRadius: t.radius.lg,
      padding: t.space.lg,
      gap: t.space.md,
    },
    cardHead: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "baseline",
      justifyContent: "space-between",
      columnGap: t.space.sm,
    },
    weekRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: t.space.md,
      minHeight: 56,
      paddingHorizontal: t.space.lg,
      paddingVertical: t.space.md,
    },
    rowOn: { backgroundColor: t.colors.surfaceVariant },
    weekRight: { alignItems: "flex-end", gap: t.space.xxs },
    runRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: t.space.md,
      minHeight: t.layout.minTouch + t.space.sm,
      paddingHorizontal: t.space.lg,
      paddingVertical: t.space.xs,
    },
    delete: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: t.space.sm,
      minHeight: t.layout.minTouch,
    },
    deletePressed: { opacity: opacity.muted },
    footer: {
      position: "absolute",
      left: 0,
      right: 0,
      bottom: 0,
      paddingHorizontal: t.layout.screenPadding,
      paddingVertical: t.space.md,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: t.colors.border,
      backgroundColor: t.colors.background,
    },
  });
