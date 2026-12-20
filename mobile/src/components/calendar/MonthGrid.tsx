import { SymbolView } from "expo-symbols";
import React from "react";
import Animated, { FadeIn } from "react-native-reanimated";
import { Pressable, StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";

import { AppText } from "@/components/ui/AppText";
import { DayMark } from "@/components/home/WeekStrip";
import { intlLocale } from "@/i18n";
import { isRun, monthMatrix } from "@/lib/plan";
import {
  displayStatus,
  fromDateKey,
  type Workout,
  type WorkoutStatus,
} from "@/lib/workouts";
import { useTheme } from "@/theme/ThemeContext";
import type { Theme } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/useThemedStyles";

type Props = {
  year: number;
  month: number; // 0–11
  byDate: Map<string, Workout>;
  todayKey: string;
  selectedKey: string;
  /** Seçili plan haftasının günleri: satırın arkasında bant */
  bandKeys: Set<string>;
  /** Planın son günü: kutusunda bayrak */
  endKey: string;
  inPlan: (key: string) => boolean;
  onSelect: (key: string) => void;
  onPrev: () => void;
  onNext: () => void;
};

export function MonthGrid({
  year,
  month,
  byDate,
  todayKey,
  selectedKey,
  bandKeys,
  endKey,
  inPlan,
  onSelect,
  onPrev,
  onNext,
}: Props) {
  const { t } = useTranslation();
  const { colors, theme } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const locale = intlLocale();
  const monthLabel = new Intl.DateTimeFormat(locale, {
    month: "long",
    year: "numeric",
  }).format(new Date(year, month, 1));
  // Pazartesiden başlayan kısa gün adları (5 Ocak 2026 bir pazartesi)
  const weekdayFmt = new Intl.DateTimeFormat(locale, { weekday: "short" });
  const weekdays = Array.from({ length: 7 }, (_, i) =>
    weekdayFmt.format(new Date(2026, 0, 5 + i)),
  );
  const rows = monthMatrix(year, month);

  return (
    <View style={styles.wrap}>
      <View style={styles.monthHead}>
        <RoundButton
          symbol="chevron.left"
          label={t("calendar.prevMonth")}
          onPress={onPrev}
        />
        <AppText
          variant="title3"
          accessibilityRole="header"
          style={styles.monthTitle}
        >
          {monthLabel.charAt(0).toLocaleUpperCase(locale) + monthLabel.slice(1)}
        </AppText>
        <RoundButton
          symbol="chevron.right"
          label={t("calendar.nextMonth")}
          onPress={onNext}
        />
      </View>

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

      <Animated.View
        key={`${year}-${month}`}
        entering={FadeIn.duration(theme.motion.duration.base)}
      >
        {rows.map((cells, r) => {
          // Bant, satırda seçili haftaya düşen ilk ve son hücre arasını kaplar
          const inBand = cells.map((k) => !!k && bandKeys.has(k));
          const first = inBand.indexOf(true);
          const last = inBand.lastIndexOf(true);
          return (
            <View key={r} style={styles.row}>
              {first >= 0 ? (
                <Animated.View
                  key={`band-${first}-${last}-${[...bandKeys][0]}`}
                  entering={FadeIn.duration(theme.motion.duration.base)}
                  pointerEvents="none"
                  style={[
                    styles.band,
                    {
                      left: `${(first / 7) * 100}%`,
                      right: `${((6 - last) / 7) * 100}%`,
                    },
                  ]}
                />
              ) : null}
              {cells.map((key, c) =>
                key ? (
                  <DayTile
                    key={key}
                    dateKey={key}
                    workout={byDate.get(key) ?? null}
                    todayKey={todayKey}
                    selected={key === selectedKey}
                    inPlan={inPlan(key)}
                    isEnd={key === endKey}
                    onPress={() => onSelect(key)}
                  />
                ) : (
                  <View key={`e${c}`} style={styles.cell} />
                ),
              )}
            </View>
          );
        })}
      </Animated.View>
      <View style={{ height: theme.space.xxs }} />
    </View>
  );
}

function DayTile({
  dateKey,
  workout,
  todayKey,
  selected,
  inPlan,
  isEnd,
  onPress,
}: {
  dateKey: string;
  workout: Workout | null;
  todayKey: string;
  selected: boolean;
  inPlan: boolean;
  isEnd: boolean;
  onPress: () => void;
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
  const type = run?.workout_type ?? "rest";

  // Ana Sayfa'nın hafta şeridiyle aynı dil: rakam + altında gün işareti; seçili gün açık hap
  const ink = selected
    ? colors.background
    : inPlan
      ? run
        ? colors.text.primary
        : colors.text.secondary
      : colors.text.disabled;

  const longDay = new Intl.DateTimeFormat(intlLocale(), {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(date);
  const statusLabel = run
    ? t(`status.${status}`)
    : inPlan
      ? t("status.rest")
      : t("calendar.offPlan");

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={t("home.dayA11y", {
        day: (isToday ? `${t("home.today")}, ` : "") + longDay,
        type: run ? t(`workoutType.${type}`) : "",
        status: statusLabel,
      })}
      accessibilityHint={isEnd ? t("calendar.finishDay") : undefined}
      style={styles.cell}
    >
      <View
        style={[
          styles.day,
          selected && styles.daySelected,
          isToday && !selected && styles.dayToday,
        ]}
      >
        <AppText
          variant="headline"
          color={ink}
          style={styles.date}
          maxFontSizeMultiplier={1.4}
        >
          {date.getDate()}
        </AppText>
        {inPlan ? (
          <View>
            <DayMark day={{ key: dateKey, date, workout: run, status }} />
            {isEnd ? (
              <View style={styles.flag}>
                <SymbolView
                  name="flag.checkered"
                  size={8}
                  tintColor={colors.background}
                  weight="bold"
                />
              </View>
            ) : null}
          </View>
        ) : (
          <View style={styles.markSpace} />
        )}
      </View>
    </Pressable>
  );
}

function RoundButton({
  symbol,
  label,
  onPress,
}: {
  symbol: "chevron.left" | "chevron.right";
  label: string;
  onPress: () => void;
}) {
  const styles = useThemedStyles(makeStyles);
  const { colors, theme } = useTheme();
  const slop = (theme.layout.minTouch - theme.layout.roundControl) / 2;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={slop}
      style={({ pressed }) => [styles.round, pressed && styles.roundPressed]}
    >
      <SymbolView
        name={symbol}
        size={15}
        tintColor={colors.text.primary}
        weight="semibold"
      />
    </Pressable>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    wrap: { gap: t.space.sm },
    monthHead: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: t.space.xs,
    },
    monthTitle: { flex: 1, textAlign: "center" },
    round: {
      width: t.layout.roundControl,
      height: t.layout.roundControl,
      borderRadius: t.radius.pill,
      backgroundColor: t.colors.surface,
      alignItems: "center",
      justifyContent: "center",
    },
    roundPressed: { backgroundColor: t.colors.surfaceVariant },
    row: { flexDirection: "row" },
    weekday: { flex: 1, textAlign: "center", fontWeight: "600" },
    // Ferahlık sütunlar arasında kalır; satır yüksekliği kısılır (özet ilk ekranda kalsın)
    cell: { flex: 1, paddingHorizontal: t.space.xxs },
    band: {
      position: "absolute",
      top: 0,
      bottom: 0,
      borderRadius: t.radius.md + t.space.xxs,
      backgroundColor: t.colors.surface,
    },
    day: {
      alignItems: "center",
      gap: t.space.xs,
      paddingVertical: t.space.xs,
      borderRadius: t.radius.md,
      borderWidth: 1.5,
      borderColor: "transparent",
    },
    daySelected: { backgroundColor: t.colors.text.primary },
    dayToday: { borderColor: t.colors.text.primary },
    date: { fontVariant: ["tabular-nums"] },
    // Plan dışı günlerde işaret yok ama satır yüksekliği aynı kalsın
    markSpace: { height: t.layout.dayMark },
    // Son gün bayrağı: işaretin sol üst köşesinde (✓ rozeti sağ altta)
    flag: {
      position: "absolute",
      top: -t.space.xs,
      left: -t.space.xs,
      width: t.layout.dayBadge - t.space.xxs,
      height: t.layout.dayBadge - t.space.xxs,
      borderRadius: t.radius.pill,
      borderWidth: 1.5,
      borderColor: t.colors.surface,
      backgroundColor: t.colors.text.primary,
      alignItems: "center",
      justifyContent: "center",
    },
  });
