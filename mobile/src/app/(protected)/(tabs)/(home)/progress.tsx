// İstatistikler — gelişimini görmek: Hafta / Ay / Yıl seçicisi, koşu ısı haritası ve dönemin
// sayıları; altında tüm zamanlar ve rozetler. Ana Sayfa'daki "Toplam … km" satırından açılır.
// Yön sözleşmesi .impeccable/surfaces/ altında.

import SegmentedControl from "@react-native-segmented-control/segmented-control";
import { useFocusEffect } from "expo-router";
import { SymbolView, type SFSymbol } from "expo-symbols";
import React, { useCallback, useContext, useMemo, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";

import {
  ActivityHeatmap,
  type DayStat,
  type Period,
} from "@/components/stats/ActivityHeatmap";
import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { GroupLabel, GroupNote, InfoRow, RowGroup } from "@/components/ui/List";
import { ScreenLoader } from "@/components/ui/ScreenLoader";
import { API_URL } from "@/constants/Config";
import { intlLocale } from "@/i18n";
import { addDays, formatDateRange, mondayOf } from "@/lib/plan";
import { formatPace, fromDateKey, toDateKey } from "@/lib/workouts";
import { useTheme } from "@/theme/ThemeContext";
import type { Theme } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/useThemedStyles";
import { AuthContext } from "@/utils/authContext";

type Summary = {
  total_distance: number;
  total_duration_mins: number;
  total_workouts: number;
  current_streak: number;
};

type Badge = {
  id: string;
  title: string;
  description: string;
  achievement_type: string;
};

type Load = "loading" | "ready" | "error";

const PERIODS: Period[] = ["week", "month", "year"];

/** Rozet türünün SF Symbol'ü; serinin alevi markanın turuncusunu taşır. */
const BADGE_SYMBOL: Record<string, SFSymbol> = {
  distance: "map.fill",
  workout_count: "figure.run",
  streak: "flame.fill",
  pace: "speedometer",
  completion: "checkmark.seal.fill",
  special: "star.fill",
};

const ProgressScreen = () => {
  const { t } = useTranslation();
  const { colors, isDark } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const { user, getValidToken, refreshUserData } = useContext(AuthContext);
  const locale = intlLocale();
  const num = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });

  const [load, setLoad] = useState<Load>("loading");
  const [refreshing, setRefreshing] = useState(false);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [days, setDays] = useState<Map<string, DayStat>>(new Map());
  const [badges, setBadges] = useState<Badge[]>([]);
  const [period, setPeriod] = useState<Period>("month");
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const todayKey = toDateKey(new Date());

  // --- Veri ---
  // Bir yıllık günlük veri tek istekte gelir; hafta ve ay ondan kesilir
  const fetchAll = useCallback(async () => {
    try {
      const token = await getValidToken();
      if (!token) throw new Error("no token");
      const headers = { Authorization: `Bearer ${token}` };
      const [sRes, cRes, aRes] = await Promise.all([
        fetch(`${API_URL}/stats/summary/`, { headers }),
        fetch(`${API_URL}/stats/charts/?period=year`, { headers }),
        fetch(`${API_URL}/achievements/`, { headers }),
      ]);
      if (!sRes.ok || !cRes.ok) throw new Error("HTTP");
      const s: Summary = await sRes.json();
      const c = await cRes.json();
      const a = aRes.ok ? await aRes.json() : [];
      const map = new Map<string, DayStat>();
      const dates: string[] = c.dates ?? [];
      dates.forEach((d, i) => {
        const km = c.datasets?.[0]?.data?.[i] ?? 0;
        if (km > 0) {
          map.set(d, {
            km,
            minutes: c.durations?.[i] ?? 0,
            count: c.counts?.[i] ?? 1,
          });
        }
      });
      setSummary(s);
      setDays(map);
      setBadges(Array.isArray(a) ? a : (a.results ?? []));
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

  // --- Dönem ---
  const fromKey =
    period === "week"
      ? mondayOf(todayKey)
      : addDays(todayKey, period === "month" ? -29 : -364);

  const totals = useMemo(() => {
    let km = 0;
    let minutes = 0;
    let runs = 0;
    for (const [k, d] of days) {
      if (k < fromKey || k > todayKey) continue;
      km += d.km;
      minutes += d.minutes;
      runs += d.count;
    }
    return { km, minutes, runs };
  }, [days, fromKey, todayKey]);
  const avgPace =
    totals.km > 0 ? formatPace((totals.minutes * 60) / totals.km) : null;

  const periodTitle =
    period === "week"
      ? t("stats.thisWeek")
      : period === "month"
        ? t("stats.last30")
        : t("stats.last12");
  const range = formatDateRange(locale, fromKey, todayKey, period === "year");

  const selected =
    selectedKey && selectedKey >= fromKey ? days.get(selectedKey) : undefined;
  const selectedLine = selectedKey
    ? `${new Intl.DateTimeFormat(locale, {
        weekday: "short",
        day: "numeric",
        month: "short",
      }).format(fromDateKey(selectedKey))} · ${
        selected
          ? t("stats.dayValue", {
              km: num.format(selected.km),
              min: selected.minutes,
            })
          : t("stats.noRun")
      }`
    : t("stats.tapDay");

  if (load === "loading") return <ScreenLoader />;

  const hours = Math.floor((summary?.total_duration_mins ?? 0) / 60);
  const mins = (summary?.total_duration_mins ?? 0) % 60;

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[
        styles.content,
        { paddingBottom: insets.bottom + styles.content.gap },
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
      {load === "error" && !summary ? (
        <View style={styles.errorBlock}>
          <AppText variant="body" color={colors.text.secondary}>
            {t("stats.loadError")}
          </AppText>
          <Button
            label={t("common.retry")}
            kind="secondary"
            onPress={fetchAll}
          />
        </View>
      ) : (
        <>
          <SegmentedControl
            values={[
              t("stats.periodWeek"),
              t("stats.periodMonth"),
              t("stats.periodYear"),
            ]}
            selectedIndex={PERIODS.indexOf(period)}
            onChange={(e) => {
              setPeriod(PERIODS[e.nativeEvent.selectedSegmentIndex]);
              setSelectedKey(null);
            }}
            appearance={isDark ? "dark" : "light"}
            style={styles.segment}
          />

          <View style={styles.card}>
            <View style={styles.cardHead}>
              <AppText variant="headline">{periodTitle}</AppText>
              <AppText
                variant="subhead"
                color={colors.text.secondary}
                style={styles.range}
              >
                {range}
              </AppText>
            </View>

            <ActivityHeatmap
              period={period}
              days={days}
              fromKey={fromKey}
              todayKey={todayKey}
              selectedKey={selectedKey}
              onSelect={(k) =>
                setSelectedKey((prev) => (prev === k ? null : k))
              }
            />

            <AppText
              variant="footnote"
              color={selectedKey ? colors.text.primary : colors.text.secondary}
              style={styles.dayLine}
              accessibilityLiveRegion="polite"
            >
              {selectedLine}
            </AppText>

            <View style={styles.trio}>
              <Stat value={num.format(totals.km)} label={t("common.km")} />
              <Stat value={String(totals.runs)} label={t("stats.runs")} />
              <Stat value={avgPace ?? "–"} label={t("stats.avgPace")} />
            </View>
          </View>

          <View>
            <GroupLabel>{t("stats.allTime")}</GroupLabel>
            <RowGroup tone="surface">
              <InfoRow
                label={t("stats.totalDistance")}
                value={`${num.format(summary?.total_distance ?? 0)} ${t("common.km")}`}
              />
              <InfoRow
                label={t("stats.totalRuns")}
                value={String(summary?.total_workouts ?? 0)}
              />
              <InfoRow
                label={t("stats.totalTime")}
                value={t("stats.durationValue", { h: hours, m: mins })}
              />
              <InfoRow
                label={t("stats.streak")}
                value={t("stats.streakValue", {
                  count: summary?.current_streak ?? 0,
                  longest: user?.longest_streak ?? 0,
                })}
              />
            </RowGroup>
          </View>

          <View>
            <GroupLabel>
              {t("stats.badges", { count: badges.length })}
            </GroupLabel>
            {badges.length ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.badges}
              >
                {badges.map((b) => (
                  <View
                    key={b.id}
                    style={styles.badge}
                    accessible
                    accessibilityLabel={`${b.title}. ${b.description}`}
                  >
                    <View style={styles.badgeDisc}>
                      <SymbolView
                        name={BADGE_SYMBOL[b.achievement_type] ?? "star.fill"}
                        size={22}
                        tintColor={
                          b.achievement_type === "streak"
                            ? colors.accent
                            : colors.text.primary
                        }
                      />
                    </View>
                    <AppText
                      variant="footnote"
                      style={styles.badgeTitle}
                      numberOfLines={2}
                    >
                      {b.title}
                    </AppText>
                  </View>
                ))}
              </ScrollView>
            ) : (
              <GroupNote>{t("stats.noBadges")}</GroupNote>
            )}
          </View>
        </>
      )}
    </ScrollView>
  );
};

function Stat({ value, label }: { value: string; label: string }) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  return (
    <View
      style={styles.stat}
      accessible
      accessibilityLabel={`${value} ${label}`}
    >
      <AppText
        variant="title2"
        style={styles.statValue}
        maxFontSizeMultiplier={1.4}
      >
        {value}
      </AppText>
      <AppText variant="footnote" color={colors.text.secondary}>
        {label}
      </AppText>
    </View>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: t.colors.background },
    content: {
      paddingHorizontal: t.layout.screenPadding,
      paddingTop: t.space.sm,
      gap: t.space.xl,
    },
    segment: { minHeight: t.layout.roundControl },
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
    range: { fontVariant: ["tabular-nums"] },
    dayLine: { fontWeight: "600", fontVariant: ["tabular-nums"] },
    trio: { flexDirection: "row", gap: t.space.md },
    stat: { flex: 1, gap: t.space.xxs },
    statValue: { fontWeight: "800", fontVariant: ["tabular-nums"] },
    errorBlock: { gap: t.space.md, marginTop: t.space.xl },
    badges: { gap: t.space.md, paddingHorizontal: t.space.xxs },
    badge: {
      width: t.layout.avatar + t.space.lg,
      alignItems: "center",
      gap: t.space.xs,
    },
    badgeDisc: {
      width: t.layout.typeDisc + t.space.md,
      height: t.layout.typeDisc + t.space.md,
      borderRadius: t.radius.pill,
      backgroundColor: t.colors.surface,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: t.colors.borderStrong,
      alignItems: "center",
      justifyContent: "center",
    },
    badgeTitle: { textAlign: "center", fontWeight: "600" },
  });

export default ProgressScreen;
