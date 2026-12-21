import { SymbolView, type SFSymbol } from "expo-symbols";
import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, { ZoomIn } from "react-native-reanimated";
import { useTranslation } from "react-i18next";

import { AppText } from "@/components/ui/AppText";
import { WORKOUT_SYMBOL } from "@/components/ui/WorkoutTypeMark";
import { intlLocale } from "@/i18n";
import type { Workout, WorkoutStatus } from "@/lib/workouts";
import { useTheme } from "@/theme/ThemeContext";
import { opacity, withAlpha, type Theme } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/useThemedStyles";

export type StripDay = {
  key: string; // YYYY-MM-DD
  date: Date;
  workout: Workout | null;
  status: WorkoutStatus | "rest";
};

type Props = {
  days: StripDay[];
  selectedKey: string;
  todayKey: string;
  onSelect: (key: string) => void;
  /** Az önce tamamlanan gün: işareti bir kez dolarak belirir (Reduce Motion'da animasyonsuz). */
  celebrateKey?: string | null;
};

/** Haftanın 7 günü; bir güne dokunmak alttaki kartı o güne çevirir. */
export function WeekStrip({
  days,
  selectedKey,
  todayKey,
  onSelect,
  celebrateKey,
}: Props) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const { t } = useTranslation();
  const weekday = new Intl.DateTimeFormat(intlLocale(), { weekday: "short" });
  const longDay = new Intl.DateTimeFormat(intlLocale(), {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  return (
    <View style={styles.strip} accessibilityRole="tablist">
      {days.map((d) => {
        const selected = d.key === selectedKey;
        const isToday = d.key === todayKey;
        // Seçili gün mürekkep hap (sahip turuncuyu burada istemedi)
        const ink = selected ? colors.background : colors.text.primary;
        const dim = selected ? colors.background : colors.text.secondary;
        const type = d.workout?.workout_type ?? "rest";
        const typeLabel = t(`workoutType.${type}`);
        const statusLabel =
          d.status === "rest" ? t("status.rest") : t(`status.${d.status}`);

        return (
          <Pressable
            key={d.key}
            onPress={() => onSelect(d.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            accessibilityLabel={t("home.dayA11y", {
              day:
                (isToday ? `${t("home.today")}, ` : "") +
                longDay.format(d.date),
              type: typeLabel,
              status: statusLabel,
            })}
            style={[
              styles.day,
              selected && styles.daySelected,
              isToday && !selected && styles.dayToday,
            ]}
          >
            <AppText variant="caption2" color={dim} style={styles.weekday}>
              {weekday.format(d.date).toLocaleUpperCase(intlLocale())}
            </AppText>
            <AppText variant="headline" color={ink} maxFontSizeMultiplier={1.4}>
              {d.date.getDate()}
            </AppText>
            <DayMark day={d} celebrate={d.key === celebrateKey} />
          </Pressable>
        );
      })}
    </View>
  );
}

/** Gün işareti — Ana Sayfa şeridi ve takvim ızgarası aynı işareti kullanır. */
export function DayMark({
  day,
  celebrate = false,
}: {
  day: StripDay;
  celebrate?: boolean;
}) {
  const styles = useThemedStyles(makeStyles);
  const { colors, theme } = useTheme();
  const type = day.workout?.workout_type;

  let symbol: SFSymbol = "minus";
  let tint = colors.text.secondary;
  let fill: string = colors.surfaceVariant;
  let ring: string | null = null;
  let done = false;

  if (day.workout && type && type !== "rest") {
    const c = colors.workout[type];
    if (day.status === "completed") {
      // Tip simgesi kalır, "yapıldı" köşedeki rozetle söylenir: tip yalnızca renkle ayrılmaz
      symbol = WORKOUT_SYMBOL[type];
      tint = colors.background;
      fill = c;
      done = true;
    } else if (day.status === "missed" || day.status === "skipped") {
      symbol = "xmark";
      tint = colors.danger;
      fill = withAlpha(colors.danger, opacity.tint);
    } else {
      symbol = WORKOUT_SYMBOL[type];
      tint = c;
      fill = "transparent";
      ring = c;
    }
  }

  return (
    <Animated.View
      key={`${day.key}-${day.status}`}
      entering={
        celebrate ? ZoomIn.duration(theme.motion.duration.slow) : undefined
      }
      style={[
        styles.mark,
        { backgroundColor: fill },
        ring ? { borderColor: ring, borderWidth: 2 } : null,
      ]}
      importantForAccessibility="no-hide-descendants"
    >
      <SymbolView name={symbol} size={12} tintColor={tint} weight="bold" />
      {done ? (
        <View style={styles.doneBadge}>
          <SymbolView
            name="checkmark"
            size={7}
            tintColor={colors.background}
            weight="black"
          />
        </View>
      ) : null}
    </Animated.View>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    strip: { flexDirection: "row", gap: t.space.xs },
    day: {
      flex: 1,
      alignItems: "center",
      gap: t.space.xs,
      paddingTop: t.space.sm,
      paddingBottom: t.space.sm,
      borderRadius: t.radius.md,
      backgroundColor: t.colors.surface,
      borderWidth: 1.5,
      borderColor: "transparent",
    },
    daySelected: { backgroundColor: t.colors.text.primary },
    dayToday: { borderColor: t.colors.text.primary },
    weekday: { fontWeight: "700" },
    mark: {
      width: t.layout.dayMark,
      height: t.layout.dayMark,
      borderRadius: t.radius.pill,
      alignItems: "center",
      justifyContent: "center",
    },
    doneBadge: {
      position: "absolute",
      right: -t.space.xxs,
      bottom: -t.space.xxs,
      width: 13,
      height: 13,
      borderRadius: 7,
      backgroundColor: t.colors.text.primary,
      borderWidth: 1.5,
      borderColor: t.colors.surface,
      alignItems: "center",
      justifyContent: "center",
    },
  });
