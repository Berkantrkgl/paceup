import React, { useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";

import { AppText } from "@/components/ui/AppText";
import { intlLocale } from "@/i18n";
import { addDays, mondayOf } from "@/lib/plan";
import { fromDateKey } from "@/lib/workouts";
import { useTheme } from "@/theme/ThemeContext";
import { opacity, withAlpha, type Theme } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/useThemedStyles";

export type DayStat = { km: number; minutes: number; count: number };
export type Period = "week" | "month" | "year";

type Props = {
  period: Period;
  days: Map<string, DayStat>;
  /** Dönemin ilk ve son günü (son gün bugün) */
  fromKey: string;
  todayKey: string;
  selectedKey: string | null;
  onSelect: (key: string) => void;
};

/** Koyuluk basamakları: koşulan km dönemin en uzun gününe göre dörde bölünür. */
const LEVELS = [0.3, 0.5, 0.72, 0.95];
const GAP_SMALL = 2;

/**
 * Koşu ısı haritası: dönemin her günü bir kare, koşulan gün km'sine göre koyulaşır.
 * Hafta ve ay pazartesiyle başlayan satırlar; yıl GitHub gibi sütun başına bir hafta.
 * Bugün ince mürekkep çerçeve, seçili gün turuncu çerçeve (markanın rengi yalnızca seçimde).
 */
export function ActivityHeatmap({
  period,
  days,
  fromKey,
  todayKey,
  selectedKey,
  onSelect,
}: Props) {
  const { colors, theme } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { t } = useTranslation();
  const locale = intlLocale();
  const [width, setWidth] = useState(0);

  const weekdayFmt = new Intl.DateTimeFormat(locale, { weekday: "short" });
  const monthFmt = new Intl.DateTimeFormat(locale, { month: "short" });
  const longFmt = new Intl.DateTimeFormat(locale, {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  const weekdays = Array.from({ length: 7 }, (_, i) =>
    weekdayFmt.format(new Date(2026, 0, 5 + i)),
  );

  // Haftalar: her biri pazartesiden pazara yedi gün
  const weeks = useMemo(() => {
    const out: string[][] = [];
    for (let m = mondayOf(fromKey); m <= todayKey; m = addDays(m, 7)) {
      out.push(Array.from({ length: 7 }, (_, i) => addDays(m, i)));
    }
    return out;
  }, [fromKey, todayKey]);

  const max = useMemo(() => {
    let m = 0;
    for (const [k, d] of days)
      if (k >= fromKey && k <= todayKey) m = Math.max(m, d.km);
    return m;
  }, [days, fromKey, todayKey]);

  const levelOf = (km: number) =>
    Math.max(0, Math.min(3, Math.floor((km / max) * 4 - 1e-9)));
  const fill = (key: string) => {
    if (key < fromKey || key > todayKey) return "transparent";
    const km = days.get(key)?.km ?? 0;
    if (!km || !max) return colors.surfaceVariant;
    return withAlpha(colors.text.primary, LEVELS[levelOf(km)]);
  };
  const kmFmt = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });

  const cell = (key: string, size: number | null, radius: number) => {
    const inRange = key >= fromKey && key <= todayKey;
    const stat = days.get(key);
    const selected = key === selectedKey;
    const isToday = key === todayKey;
    return (
      <Pressable
        key={key}
        disabled={!inRange}
        onPress={() => onSelect(key)}
        accessibilityRole="button"
        accessibilityState={{ selected }}
        accessibilityLabel={t("stats.dayA11y", {
          day: longFmt.format(fromDateKey(key)),
          value: stat?.km
            ? t("stats.dayValue", {
                km: new Intl.NumberFormat(locale, {
                  maximumFractionDigits: 1,
                }).format(stat.km),
                min: stat.minutes,
              })
            : t("stats.noRun"),
        })}
        style={[
          size ? { width: size, height: size } : styles.flexCell,
          {
            borderRadius: radius,
            backgroundColor: fill(key),
          },
          isToday && styles.today,
          selected && styles.selected,
        ]}
      >
        {/* Hafta ve ayda kutunun içinde km: sayı büyük, birim küçük; koyu kutuda açık yazı */}
        {!size && inRange && stat?.km ? (
          <View style={styles.kmWrap} pointerEvents="none">
            <AppText
              variant="subhead"
              color={
                levelOf(stat.km) >= 2 ? colors.background : colors.text.primary
              }
              style={styles.kmValue}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.7}
              maxFontSizeMultiplier={1.2}
            >
              {kmFmt.format(stat.km)}
            </AppText>
            <AppText
              variant="caption2"
              color={withAlpha(
                levelOf(stat.km) >= 2 ? colors.background : colors.text.primary,
                opacity.muted + opacity.tint,
              )}
              style={styles.kmUnit}
              maxFontSizeMultiplier={1.2}
            >
              {t("common.km")}
            </AppText>
          </View>
        ) : null}
      </Pressable>
    );
  };

  if (period !== "year") {
    return (
      <View style={styles.wrap}>
        <View style={styles.row}>
          {weekdays.map((d) => (
            <AppText
              key={d}
              variant="caption2"
              color={colors.text.secondary}
              style={styles.weekday}
              maxFontSizeMultiplier={1.2}
            >
              {d}
            </AppText>
          ))}
        </View>
        {weeks.map((w) => (
          <View key={w[0]} style={styles.row}>
            {w.map((k) => cell(k, null, theme.radius.sm))}
          </View>
        ))}
      </View>
    );
  }

  // Yıl: sütun başına bir hafta, satır başına bir gün; kare boyu genişlikten
  const cols = weeks.length;
  // Kesirli boy: ızgara kartın genişliğini sağa kadar doldurur
  const size = width ? (width - (cols - 1) * GAP_SMALL) / cols : 0;
  let lastLabelCol = -10;
  const monthLabels = weeks.map((w, c) => {
    const first = w.find((k) => fromDateKey(k).getDate() === 1);
    // Ay adları en az beş hafta arayla: dar sütunlarda birbirine değmesin
    if (!first || c - lastLabelCol < 5) return null;
    lastLabelCol = c;
    return { c, label: monthFmt.format(fromDateKey(first)) };
  });

  return (
    <View
      style={styles.wrap}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
    >
      {size ? (
        <>
          <View style={[styles.monthRow, { height: theme.space.lg }]}>
            {monthLabels.map((m) =>
              m ? (
                <AppText
                  key={m.c}
                  variant="caption2"
                  color={colors.text.secondary}
                  style={[
                    styles.monthLabel,
                    { left: m.c * (size + GAP_SMALL) },
                  ]}
                  maxFontSizeMultiplier={1.2}
                  numberOfLines={1}
                >
                  {m.label}
                </AppText>
              ) : null,
            )}
          </View>
          <View style={styles.yearGrid}>
            {weeks.map((w) => (
              <View key={w[0]} style={styles.yearCol}>
                {w.map((k) => cell(k, size, Math.min(2, size / 4)))}
              </View>
            ))}
          </View>
        </>
      ) : null}
    </View>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    wrap: { gap: t.space.xs + t.space.xxs },
    row: { flexDirection: "row", gap: t.space.xs + t.space.xxs },
    weekday: { flex: 1, textAlign: "center", fontWeight: "600" },
    flexCell: { flex: 1, aspectRatio: 1 },
    kmWrap: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: t.space.xxs,
    },
    kmValue: { fontWeight: "800", fontVariant: ["tabular-nums"] },
    kmUnit: { fontWeight: "600", marginTop: -t.space.xxs },
    today: { borderWidth: 1.5, borderColor: t.colors.text.primary },
    selected: { borderWidth: 2, borderColor: t.colors.accent },
    monthRow: { position: "relative" },
    monthLabel: { position: "absolute", top: 0, fontWeight: "600" },
    yearGrid: { flexDirection: "row", gap: GAP_SMALL },
    yearCol: { gap: GAP_SMALL },
  });
