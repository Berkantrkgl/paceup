import { SymbolView } from "expo-symbols";
import React, { memo, useMemo } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, { LinearTransition } from "react-native-reanimated";
import { useTranslation } from "react-i18next";

import { AppText } from "@/components/ui/AppText";
import { WORKOUT_SYMBOL } from "@/components/ui/WorkoutTypeMark";
import { intlLocale } from "@/i18n";
import { addDays, isRun, type PlanWeek } from "@/lib/plan";
import {
  displayStatus,
  fromDateKey,
  type Workout,
  type WorkoutStatus,
} from "@/lib/workouts";
import { useTheme } from "@/theme/ThemeContext";
import { opacity, withAlpha, type Theme } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/useThemedStyles";

type Props = {
  weeks: PlanWeek[];
  byDate: Map<string, Workout>;
  todayKey: string;
  selectedKey: string;
  selectedWeek: number;
  /** Planın son koşusu: kutusunda bayrak */
  finishKey: string | null;
  inPlan: (key: string) => boolean;
  onSelect: (key: string) => void;
  /** Seçili haftanın satırının bu bileşen içindeki yeri (görünür alana kaydırmak için) */
  onSelectedRowLayout: (y: number, h: number) => void;
};

/**
 * Planın tamamı tek takvimde: her satır bir plan haftası (pazartesi–pazar), haftalar arasında ince
 * çizgi, ay başlayan satırın üstünde ayın adı. Ay çevirmek yok, plan dışında satır yok.
 */
export function PlanCalendar({
  weeks,
  byDate,
  todayKey,
  selectedKey,
  selectedWeek,
  finishKey,
  inPlan,
  onSelect,
  onSelectedRowLayout,
}: Props) {
  const { colors, theme } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const locale = intlLocale();
  // Biçimlendiriciler dil başına bir kez: uzun planda her dokunuş her kutuyu yeniden çizer
  const fmt = useMemo(
    () => ({
      weekday: new Intl.DateTimeFormat(locale, { weekday: "short" }),
      month: new Intl.DateTimeFormat(locale, { month: "long" }),
      monthYear: new Intl.DateTimeFormat(locale, {
        month: "long",
        year: "numeric",
      }),
      longDay: new Intl.DateTimeFormat(locale, {
        weekday: "long",
        day: "numeric",
        month: "long",
      }),
    }),
    [locale],
  );
  // Pazartesiden başlayan kısa gün adları (5 Ocak 2026 bir pazartesi)
  const weekdays = Array.from({ length: 7 }, (_, i) =>
    fmt.weekday.format(new Date(2026, 0, 5 + i)),
  );
  const thisYear = fromDateKey(todayKey).getFullYear();
  const monthName = (key: string) => {
    const d = fromDateKey(key);
    const label = (
      d.getFullYear() !== thisYear ? fmt.monthYear : fmt.month
    ).format(d);
    return label.charAt(0).toLocaleUpperCase(locale) + label.slice(1);
  };
  const layout = LinearTransition.duration(theme.motion.duration.base);
  // Satırın üstündeki son ay başlığı: o aya ait olmayan günler (ör. "Ocak" altında 28–31 Aralık) silik
  let headingMonth = -1;

  return (
    <View style={styles.wrap}>
      <View
        style={styles.row}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {weekdays.map((d) => (
          <AppText
            key={d}
            variant="footnote"
            color={colors.text.secondary}
            style={styles.weekday}
            maxFontSizeMultiplier={1.3}
          >
            {d}
          </AppText>
        ))}
      </View>

      {weeks.map((w) => {
        const days = Array.from({ length: 7 }, (_, i) =>
          addDays(w.startKey, i),
        );
        // Ayın adı: ilk satırın üstünde ve ayın 1'ini taşıyan satırın üstünde
        const first = days.find((k) => fromDateKey(k).getDate() === 1);
        const headKey =
          w.index === 1 ? (first ?? days.find(inPlan) ?? days[0]) : first;
        const month = headKey ? monthName(headKey) : null;
        if (headKey) headingMonth = fromDateKey(headKey).getMonth();
        const selected = w.index === selectedWeek;
        return (
          <React.Fragment key={w.index}>
            {month ? (
              <Animated.View layout={layout}>
                <AppText
                  variant="headline"
                  accessibilityRole="header"
                  style={styles.month}
                >
                  {month}
                </AppText>
              </Animated.View>
            ) : null}
            <Animated.View
              layout={layout}
              // Haftalar arası ince çizgi; ay başlığının hemen altındaki satırda çizgi yok
              style={[styles.row, styles.week, !month && styles.divider]}
              onLayout={
                selected
                  ? (e) =>
                      onSelectedRowLayout(
                        e.nativeEvent.layout.y,
                        e.nativeEvent.layout.height,
                      )
                  : undefined
              }
            >
              {days.map((key) => (
                <DayTile
                  key={key}
                  dateKey={key}
                  workout={byDate.get(key) ?? null}
                  todayKey={todayKey}
                  selected={key === selectedKey}
                  inPlan={inPlan(key)}
                  isFinish={key === finishKey}
                  longDay={fmt.longDay.format(fromDateKey(key))}
                  otherMonth={fromDateKey(key).getMonth() !== headingMonth}
                  onSelect={onSelect}
                />
              ))}
            </Animated.View>
          </React.Fragment>
        );
      })}
    </View>
  );
}

const DayTile = memo(function DayTile({
  dateKey,
  workout,
  todayKey,
  selected,
  inPlan,
  isFinish,
  longDay,
  otherMonth,
  onSelect,
}: {
  dateKey: string;
  workout: Workout | null;
  todayKey: string;
  selected: boolean;
  inPlan: boolean;
  isFinish: boolean;
  longDay: string;
  /** Satırın ay başlığına ait olmayan gün: hafif silik */
  otherMonth: boolean;
  onSelect: (key: string) => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const date = fromDateKey(dateKey);
  const isToday = dateKey === todayKey;
  const run = isRun(workout) ? workout : null;
  const status: WorkoutStatus | "rest" = run
    ? displayStatus(run, todayKey)
    : "rest";
  const done = status === "completed";
  const missed = status === "missed" || status === "skipped";
  const tone = run ? colors.workout[run.workout_type] : null;

  const statusLabel = run
    ? t(`status.${status}`)
    : inPlan
      ? t("status.rest")
      : t("calendar.offPlan");

  // Kenar: seçili gün 2pt turuncu, bugün 1.5pt mürekkep, koşu günü tipinin renginde ince çizgi
  const edge = selected
    ? { borderColor: colors.accent, borderWidth: 2 }
    : isToday
      ? { borderColor: colors.text.primary, borderWidth: 1.5 }
      : tone
        ? { borderColor: withAlpha(tone, opacity.muted), borderWidth: 1 }
        : null;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      // Koşusuz günde tip yok: "…, , Dinlenme" okunmasın
      accessibilityLabel={
        run
          ? t("home.dayA11y", {
              day: (isToday ? `${t("home.today")}, ` : "") + longDay,
              type: t(`workoutType.${run.workout_type}`),
              status: statusLabel,
            })
          : t("calendar.dayA11yRest", {
              day: (isToday ? `${t("home.today")}, ` : "") + longDay,
              status: statusLabel,
            })
      }
      accessibilityHint={isFinish ? t("calendar.finishRunA11y") : undefined}
      onPress={() => onSelect(dateKey)}
      style={styles.cell}
    >
      {({ pressed }) => (
        <View
          style={[
            styles.tile,
            tone && {
              backgroundColor: withAlpha(
                tone,
                done ? opacity.done : opacity.tint,
              ),
            },
            edge,
            otherMonth && !selected && !isToday && styles.otherMonth,
            pressed && styles.pressed,
          ]}
        >
          <AppText
            variant="subhead"
            color={
              run
                ? colors.text.primary
                : inPlan || isToday || selected
                  ? colors.text.secondary
                  : colors.text.disabled
            }
            style={styles.date}
            maxFontSizeMultiplier={1.3}
          >
            {date.getDate()}
          </AppText>
          {run && tone ? (
            <SymbolView
              name={WORKOUT_SYMBOL[run.workout_type]}
              size={11}
              tintColor={done ? colors.text.primary : tone}
              weight="bold"
              style={styles.symbol}
            />
          ) : (
            <View style={styles.symbol} />
          )}
          {done || missed ? (
            <View
              style={[
                styles.badge,
                styles.badgeEnd,
                { backgroundColor: done ? colors.success : colors.danger },
              ]}
            >
              <SymbolView
                name={done ? "checkmark" : "xmark"}
                size={7}
                tintColor={colors.background}
                weight="black"
              />
            </View>
          ) : null}
          {isFinish ? (
            <View
              style={[
                styles.badge,
                styles.badgeStart,
                { backgroundColor: colors.text.primary },
              ]}
            >
              <SymbolView
                name="flag.checkered"
                size={8}
                tintColor={colors.background}
                weight="bold"
              />
            </View>
          ) : null}
        </View>
      )}
    </Pressable>
  );
});

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    // Üstteki km grafiğinden ayrılsın: ekran aralığına (lg) ek boşluk
    wrap: { gap: t.space.xs, paddingTop: t.space.xl },
    row: { flexDirection: "row", alignItems: "center" },
    weekday: { flex: 1, textAlign: "center", fontWeight: "600" },
    month: { marginTop: t.space.md, marginBottom: t.space.xxs },
    // Dikey dolgu köşedeki rozetin taşma payı kadar: rozet üstteki satıra binmez
    week: { paddingVertical: t.space.xs },
    divider: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: t.colors.border,
    },
    cell: { flex: 1, paddingHorizontal: t.space.xxs },
    tile: {
      alignItems: "center",
      justifyContent: "center",
      paddingVertical: t.space.xs,
      borderRadius: t.radius.md - t.space.xxs,
      borderWidth: 1,
      borderColor: "transparent",
    },
    pressed: { opacity: opacity.muted },
    otherMonth: { opacity: opacity.muted },
    date: { fontWeight: "600", fontVariant: ["tabular-nums"] },
    symbol: { width: t.space.md, height: t.space.md, marginTop: t.space.xxs },
    badge: {
      position: "absolute",
      top: -t.space.xs,
      width: t.layout.dayBadge - t.space.xxs,
      height: t.layout.dayBadge - t.space.xxs,
      borderRadius: t.radius.pill,
      borderWidth: 1.5,
      borderColor: t.colors.background,
      alignItems: "center",
      justifyContent: "center",
    },
    badgeEnd: { right: -t.space.xs },
    badgeStart: { left: -t.space.xs },
  });
