import { SymbolView } from "expo-symbols";
import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";

import { AppText } from "@/components/ui/AppText";
import { intlLocale } from "@/i18n";
import type { PlanWeek } from "@/lib/plan";
import { fromDateKey } from "@/lib/workouts";
import { useTheme } from "@/theme/ThemeContext";
import { space, type Theme } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/useThemedStyles";

type Props = {
  weeks: PlanWeek[];
  selectedWeek: number;
  currentWeek: number | null;
  endKey: string;
  onSelect: (week: number) => void;
};

const GAP = space.xs + space.xxs;

/** Uzun planlarda etiketler sıkışmasın: 12 haftadan fazlaysa her dördüncü hafta ve bu hafta yazılır. */
const LABEL_EVERY_AFTER = 12;

/**
 * Planın şekli: her hafta bir çubuk, boyu planlanan km, dolu kısmı yapılan km.
 * Bir çubuğa dokunmak takvimi o haftaya götürür.
 */
export function VolumeChart({
  weeks,
  selectedWeek,
  currentWeek,
  endKey,
  onSelect,
}: Props) {
  const { t } = useTranslation();
  const { colors, theme } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const num = new Intl.NumberFormat(intlLocale(), { maximumFractionDigits: 1 });
  const endDate = new Intl.DateTimeFormat(intlLocale(), {
    day: "numeric",
    month: "long",
  }).format(fromDateKey(endKey));

  const max = Math.max(1, ...weeks.map((w) => w.plannedKm));
  const sel = weeks[selectedWeek - 1];
  const sparse = weeks.length > LABEL_EVERY_AFTER;

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <AppText variant="headline">{t("calendar.volumeTitle")}</AppText>
        {sel ? (
          <AppText
            variant="subhead"
            color={colors.text.secondary}
            style={styles.value}
          >
            {t("calendar.weekValue", {
              week: sel.index,
              done: num.format(sel.doneKm),
              planned: num.format(sel.plannedKm),
            })}
          </AppText>
        ) : null}
      </View>

      {/* VoiceOver için tek ayarlanabilir kontrol: dar sütunlar tek tek hedeflenmez, yukarı/aşağı kaydırarak hafta değişir */}
      <View
        style={styles.plot}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={`${t("calendar.weeksA11y")}. ${t("calendar.finishA11y", { date: endDate })}`}
        accessibilityValue={{
          text: sel
            ? t("calendar.weekA11y", {
                week: sel.index,
                done: num.format(sel.doneKm),
                planned: num.format(sel.plannedKm),
              })
            : undefined,
        }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={(e) => {
          const next =
            selectedWeek + (e.nativeEvent.actionName === "increment" ? 1 : -1);
          if (next >= 1 && next <= weeks.length) onSelect(next);
        }}
      >
        {weeks.map((w) => {
          const selected = w.index === selectedWeek;
          const height = Math.max(
            theme.space.sm,
            (w.plannedKm / max) * theme.layout.volumeBar,
          );
          const done = w.plannedKm ? Math.min(1, w.doneKm / w.plannedKm) : 0;
          const showLabel =
            !sparse ||
            w.index === 1 ||
            w.index % 4 === 0 ||
            w.index === currentWeek ||
            selected;
          return (
            <Pressable
              key={w.index}
              onPress={() => onSelect(w.index)}
              // Sütunlar dar: dokunma alanı yanlarda aradaki boşluğun yarısına kadar genişler
              hitSlop={{
                top: theme.space.sm,
                bottom: theme.space.sm,
                left: GAP / 2,
                right: GAP / 2,
              }}
              style={styles.column}
            >
              <View
                style={[styles.bar, { height }, selected && styles.barSelected]}
              >
                <View style={[styles.fill, { height: `${done * 100}%` }]} />
              </View>
              <AppText
                variant="caption2"
                color={
                  selected || w.index === currentWeek
                    ? colors.text.primary
                    : colors.text.secondary
                }
                style={styles.label}
                maxFontSizeMultiplier={1.2}
              >
                {showLabel ? t("calendar.weekShort", { n: w.index }) : " "}
              </AppText>
            </Pressable>
          );
        })}

        {/* Planın son günü: çubukların bittiği yerde bayrak */}
        <View style={styles.finish}>
          <SymbolView
            name="flag.checkered"
            size={15}
            tintColor={colors.text.primary}
          />
          <AppText
            variant="caption2"
            style={styles.label}
            maxFontSizeMultiplier={1.2}
          >
            {" "}
          </AppText>
        </View>
      </View>
    </View>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    card: {
      backgroundColor: t.colors.surface,
      borderRadius: t.radius.lg,
      padding: t.space.lg,
      gap: t.space.md,
    },
    head: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "baseline",
      justifyContent: "space-between",
      columnGap: t.space.sm,
    },
    value: { fontVariant: ["tabular-nums"] },
    plot: {
      flexDirection: "row",
      alignItems: "flex-end",
      gap: GAP,
    },
    column: { flex: 1, alignItems: "stretch", gap: t.space.xs },
    // Planlanan km içi boş çizilir; yalnızca yapılan km dolu: seçim çerçeveyle söylenir, dolguyla değil
    bar: {
      borderRadius: t.radius.sm,
      backgroundColor: "transparent",
      borderWidth: 1.5,
      borderColor: t.colors.borderStrong,
      justifyContent: "flex-end",
      overflow: "hidden",
    },
    barSelected: { borderColor: t.colors.text.primary },
    fill: { width: "100%", backgroundColor: t.colors.text.secondary },
    label: { fontWeight: "700", textAlign: "center" },
    finish: { alignItems: "center", gap: t.space.xs },
  });
