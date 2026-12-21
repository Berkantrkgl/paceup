import { SymbolView, type SFSymbol } from "expo-symbols";
import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { useTranslation } from "react-i18next";

import { AppText } from "@/components/ui/AppText";
import { Chip } from "@/components/ui/Chip";
import { WORKOUT_SYMBOL } from "@/components/ui/WorkoutTypeMark";
import { intlLocale } from "@/i18n";
import {
  formatPace,
  fromDateKey,
  type Workout,
  type WorkoutStatus,
} from "@/lib/workouts";
import { useTheme } from "@/theme/ThemeContext";
import { opacity, withAlpha, type Theme } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/useThemedStyles";

const NBSP = "\u00A0";

type Props = {
  dateKey: string;
  run: Workout | null;
  status: WorkoutStatus | "rest";
  isToday: boolean;
  inPlan: boolean;
  /** Gün planın başlangıcından önceyse kaç gün kaldığı; değilse 0 */
  daysToStart: number;
  /** Kaçan gün sunucunun taşıyacağı zincirdeyse "Kaydır" çıkar; değilse Pacer'a telafi sorusu */
  canReschedule: boolean;
  onOpen: () => void;
  onReschedule: () => void;
  onMakeUp: () => void;
};

/** Takvimde seçili gün: ne koşulacak (ya da ne koşuldu), dokununca detay açılır. */
export function DayPreview({
  dateKey,
  run,
  status,
  isToday,
  inPlan,
  daysToStart,
  canReschedule,
  onOpen,
  onReschedule,
  onMakeUp,
}: Props) {
  const { t } = useTranslation();
  const { colors, theme } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const num = new Intl.NumberFormat(intlLocale(), { maximumFractionDigits: 1 });
  const day = new Intl.DateTimeFormat(intlLocale(), {
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(fromDateKey(dateKey));
  const when = isToday ? t("home.today") : day;

  if (!run) {
    return (
      <Animated.View
        key={dateKey}
        entering={FadeIn.duration(theme.motion.duration.base)}
        style={[styles.card, styles.row]}
      >
        <Mark
          symbol={inPlan ? WORKOUT_SYMBOL.rest : "calendar"}
          color={inPlan ? colors.workout.rest : colors.text.secondary}
        />
        <View style={styles.flex}>
          <AppText variant="headline">
            {inPlan
              ? t("calendar.restDay")
              : daysToStart === 1
                ? t("calendar.startsTomorrow")
                : daysToStart > 1
                  ? t("calendar.startsIn", { count: daysToStart })
                  : t("calendar.offPlan")}
          </AppText>
          <AppText variant="subhead" color={colors.text.secondary}>
            {when}
          </AppText>
        </View>
      </Animated.View>
    );
  }

  const done = status === "completed";
  const missed = status === "missed" || status === "skipped";
  const c = colors.workout[run.workout_type];
  const km =
    done && run.result ? run.result.actual_distance : run.planned_distance;
  const mins =
    done && run.result ? run.result.actual_duration : run.planned_duration;
  const pace = formatPace(
    done && run.result
      ? run.result.actual_pace_seconds
      : run.target_pace_seconds,
  );
  const detail = [
    done ? t("status.completed") : missed ? t(`status.${status}`) : null,
    t(`workoutType.${run.workout_type}`),
    // Sayı ile birimi bölünmez boşluk tutar: "100 / dk" gibi satır kırılmaz
    mins ? `${mins}${NBSP}${t("common.min")}` : null,
    pace && !missed ? `${pace}${NBSP}/km` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <Animated.View
      key={dateKey}
      entering={FadeIn.duration(theme.motion.duration.base)}
      style={styles.card}
    >
      <Pressable
        onPress={onOpen}
        accessibilityRole="button"
        accessibilityLabel={`${when}, ${run.title}, ${detail}, ${num.format(km)} ${t("common.km")}`}
        accessibilityHint={t("home.openWorkoutA11y")}
        style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      >
        <Mark symbol={WORKOUT_SYMBOL[run.workout_type]} color={c} />
        <View style={styles.flex}>
          <AppText variant="headline" numberOfLines={2}>
            {`${when} · ${run.title}`}
          </AppText>
          <View style={styles.detailLine}>
            {done ? (
              <SymbolView
                name="checkmark.circle.fill"
                size={13}
                tintColor={colors.success}
                style={styles.statusMark}
              />
            ) : missed ? (
              <SymbolView
                name="xmark.circle.fill"
                size={13}
                tintColor={colors.danger}
                style={styles.statusMark}
              />
            ) : null}
            <AppText
              variant="subhead"
              color={colors.text.secondary}
              style={styles.flex}
            >
              {detail}
            </AppText>
          </View>
        </View>
        <AppText variant="title3" style={styles.km} maxFontSizeMultiplier={1.4}>
          {num.format(km)}
          <AppText variant="footnote" color={colors.text.secondary}>
            {`${NBSP}${t("common.km")}`}
          </AppText>
        </AppText>
        <SymbolView
          name="chevron.right"
          size={13}
          tintColor={colors.text.secondary}
          weight="semibold"
        />
      </Pressable>

      {missed ? (
        <View style={styles.actions}>
          {canReschedule ? (
            <Chip label={t("calendar.reschedule")} onPress={onReschedule} />
          ) : null}
          <Chip label={t("pacerChips.makeUp")} onPress={onMakeUp} />
        </View>
      ) : null}
    </Animated.View>
  );
}

function Mark({ symbol, color }: { symbol: SFSymbol; color: string }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View
      style={[styles.mark, { backgroundColor: withAlpha(color, opacity.tag) }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <SymbolView name={symbol} size={15} tintColor={color} weight="bold" />
    </View>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    card: {
      backgroundColor: t.colors.surface,
      borderRadius: t.radius.lg,
      overflow: "hidden",
    },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: t.space.md,
      paddingHorizontal: t.space.lg,
      paddingVertical: t.space.md,
      minHeight: t.layout.minTouch + t.space.md,
    },
    pressed: { backgroundColor: t.colors.surfaceVariant },
    flex: { flex: 1 },
    // Simge sarılan metnin ortasına değil ilk satırına hizalanır
    detailLine: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: t.space.xs,
    },
    statusMark: {
      width: 13,
      height: t.type.subhead.lineHeight,
    },
    km: { fontWeight: "800", fontVariant: ["tabular-nums"] },
    mark: {
      width: t.layout.roundControl,
      height: t.layout.roundControl,
      borderRadius: t.radius.pill,
      alignItems: "center",
      justifyContent: "center",
    },
    actions: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: t.space.sm,
      paddingHorizontal: t.space.lg,
      paddingBottom: t.space.md,
    },
  });
