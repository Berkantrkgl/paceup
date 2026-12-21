import { SymbolView } from "expo-symbols";
import React, { useMemo } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";

import { AppText } from "@/components/ui/AppText";
import { intlLocale } from "@/i18n";
import {
  daysBetween,
  formatDateRange,
  planWeekOf,
  planWeeks,
} from "@/lib/plan";
import { fromDateKey, type Program } from "@/lib/workouts";
import { useTheme } from "@/theme/ThemeContext";
import type { Theme } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/useThemedStyles";

import { PlanBars } from "./PlanBars";

type Props = {
  program: Program;
  todayKey: string;
  onOpen: () => void;
  onMore: () => void;
  /** Pacer planı bu oturumda kurduysa çubuklar büyüyerek gelir. */
  fresh?: boolean;
};

export function planPercent(p: Program): number {
  if (typeof p.progress_percent === "number")
    return Math.round(p.progress_percent);
  return p.total_workouts_count
    ? Math.round((p.completed_workouts_count / p.total_workouts_count) * 100)
    : 0;
}

export function planDates(p: Program, withYear = false): string {
  return formatDateRange(intlLocale(), p.start_date, p.end_date, withYear);
}

/**
 * Pacer'ın sohbette kurduğu plan: kurulduğu yerde durur.
 * Üstte durum etiketi ve seçenekler, başlık ve tarihler, planın haftalık şekli,
 * altta üç ağır rakam.
 */
export function PlanCard({ program, todayKey, onOpen, onMore, fresh }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const num = new Intl.NumberFormat(intlLocale(), { maximumFractionDigits: 0 });

  // Sonda koşusu olmayan hafta (bitiş günü pazartesiye taşınca) boş çubuk olmasın
  const weeks = useMemo(() => {
    const all = planWeeks(program, program.workouts ?? [], todayKey);
    let end = all.length;
    while (end > 1 && all[end - 1].plannedKm === 0) end--;
    return all.slice(0, end);
  }, [program, todayKey]);
  const active = program.status === "active";
  const currentWeek = active ? planWeekOf(program, todayKey) : null;
  const doneKm = weeks.reduce((sum, w) => sum + w.doneKm, 0);
  const percent = planPercent(program);
  const daysLeft = Math.max(0, daysBetween(todayKey, program.end_date));
  const upcoming = active && todayKey < program.start_date;
  const plannedKm = weeks.reduce((sum, w) => sum + w.plannedKm, 0);
  const runsPerWeek = program.running_days?.length ?? 0;

  let tag: string;
  if (!active) {
    tag =
      program.status === "completed"
        ? t("plans.completedTag")
        : t("plans.archivedTag");
  } else if (todayKey < program.start_date) {
    tag = t("plans.upcomingTag", {
      date: new Intl.DateTimeFormat(intlLocale(), {
        day: "numeric",
        month: "long",
      }).format(fromDateKey(program.start_date)),
    });
  } else {
    tag = t("plans.activeTag", {
      week: currentWeek ?? weeks.length,
      total: weeks.length,
    });
  }

  const meta = [
    planDates(program),
    runsPerWeek ? t("plans.perWeek", { count: runsPerWeek }) : null,
  ]
    .filter(Boolean)
    .join(" · ");

  // Başlamamış planda sıfırlar değil, doğru olan: kaç hafta, kaç km, kaç gün sonra
  const stats: { value: string; label: string }[] = upcoming
    ? [
        { value: num.format(weeks.length), label: t("plans.weeksUnit") },
        { value: num.format(plannedKm), label: t("plans.kmPlanned") },
        {
          value: num.format(daysBetween(todayKey, program.start_date)),
          label: t("plans.daysToStart"),
        },
      ]
    : [
        { value: num.format(percent), label: t("plans.percentDone") },
        { value: num.format(doneKm), label: t("plans.kmDone") },
        active
          ? { value: num.format(daysLeft), label: t("plans.daysLeft") }
          : { value: num.format(weeks.length), label: t("plans.weeksUnit") },
      ];

  return (
    <View style={styles.card}>
      <Pressable
        onPress={onOpen}
        accessibilityRole="button"
        accessibilityLabel={t("plans.planA11y", {
          title: program.title,
          status: tag,
          percent,
        })}
        accessibilityHint={t("plans.openPlan")}
        style={({ pressed }) => [styles.body, pressed && styles.pressed]}
      >
        <View style={styles.topRow}>
          <View style={styles.tag}>
            <AppText variant="footnote" style={styles.tagText}>
              {tag}
            </AppText>
          </View>
        </View>

        <View style={styles.titleGroup}>
          <AppText variant="title2">{program.title}</AppText>
          <AppText variant="subhead" color={colors.text.secondary}>
            {meta}
          </AppText>
        </View>

        {weeks.length > 0 ? (
          <PlanBars weeks={weeks} currentWeek={currentWeek} growIn={fresh} />
        ) : null}

        <View style={styles.stats}>
          {stats.map((s) => (
            <View key={s.label} style={styles.stat}>
              <AppText variant="title2" style={styles.numeral}>
                {s.value}
              </AppText>
              <AppText variant="footnote" color={colors.text.secondary}>
                {s.label}
              </AppText>
            </View>
          ))}
        </View>
      </Pressable>

      {/* Seçenekler: aktif yap / arşive kaldır / sil — iOS eylem listesi */}
      <Pressable
        onPress={onMore}
        accessibilityRole="button"
        accessibilityLabel={t("plans.moreA11y")}
        hitSlop={4}
        style={({ pressed }) => [styles.more, pressed && styles.morePressed]}
      >
        <SymbolView
          name="ellipsis"
          size={17}
          weight="semibold"
          tintColor={colors.text.primary}
        />
      </Pressable>
    </View>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    card: {
      backgroundColor: t.colors.surface,
      borderRadius: t.radius.xl,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: t.colors.borderStrong,
      overflow: "hidden",
    },
    body: { padding: t.space.lg, gap: t.space.lg },
    pressed: { backgroundColor: t.colors.surfaceVariant },
    topRow: {
      flexDirection: "row",
      alignItems: "center",
      // Sağ üstteki seçenek düğmesine yer
      paddingRight: t.layout.roundControl + t.space.sm,
      minHeight: t.layout.roundControl,
    },
    tag: {
      backgroundColor: t.colors.surfaceVariant,
      borderRadius: t.radius.pill,
      paddingHorizontal: t.space.md,
      paddingVertical: t.space.xs,
    },
    tagText: { fontWeight: "700" },
    titleGroup: { gap: t.space.xxs },
    stats: { flexDirection: "row", flexWrap: "wrap", columnGap: t.space.xl },
    stat: { gap: t.space.xxs },
    numeral: { fontWeight: "800", fontVariant: ["tabular-nums"] },
    more: {
      position: "absolute",
      top: t.space.lg,
      right: t.space.lg,
      width: t.layout.roundControl,
      height: t.layout.roundControl,
      borderRadius: t.layout.roundControl / 2,
      backgroundColor: t.colors.surfaceVariant,
      alignItems: "center",
      justifyContent: "center",
    },
    morePressed: { backgroundColor: t.colors.borderStrong },
  });
