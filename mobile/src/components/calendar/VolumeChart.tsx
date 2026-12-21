import { SymbolView } from "expo-symbols";
import React, { useState } from "react";
import { PixelRatio, Pressable, StyleSheet, View } from "react-native";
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

/** Etiket kutusu: en geniş iki haneli etiket ("W24", caption2 kalın) 1× yazı boyunda. */
const LABEL_W = 24;
/** Bitiş bayrağının sütunu (SF Symbol boyu). */
const FINISH_W = 15;
/** Etiket yazı boyu sınırı: büyük yazıda etiketler seyrelir, grafik taşmaz. */
const LABEL_MAX_SCALE = 1.2;

/**
 * Kaç haftada bir etiket yazılır: sütun aralığı etiketi taşıyana kadar 1, 2, 4… hafta.
 * Genişlik henüz ölçülmediyse kısa planlarda hepsi, uzunlarda dörtte bir.
 */
function labelStep(plotW: number, count: number): number {
  if (!plotW) return count > 12 ? 4 : 1;
  const pitch = (plotW - FINISH_W) / count;
  const need = LABEL_W * Math.min(PixelRatio.getFontScale(), LABEL_MAX_SCALE);
  let step = 1;
  while (step * pitch < need && step < count) step *= 2;
  return step;
}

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
  const [plotW, setPlotW] = useState(0);
  const step = labelStep(plotW, weeks.length);
  // Seçili hafta ve bu hafta her zaman yazılır; yanlarındaki sıradan etiketler üst üste binmesin diye düşer
  const emphasised = [selectedWeek, currentWeek].filter(
    (n): n is number => !!n && n <= weeks.length,
  );
  const showLabel = (n: number) => {
    if (n === selectedWeek) return true;
    const near = (m: number) => m !== n && Math.abs(m - n) < step;
    if (n === currentWeek) return !near(selectedWeek);
    return (n - 1) % step === 0 && !emphasised.some(near);
  };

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
        onLayout={(e) => setPlotW(e.nativeEvent.layout.width)}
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
                  selected
                    ? colors.accent
                    : w.index === currentWeek
                      ? colors.text.primary
                      : colors.text.secondary
                }
                style={[styles.label, styles.weekLabel]}
                numberOfLines={1}
                maxFontSizeMultiplier={LABEL_MAX_SCALE}
              >
                {showLabel(w.index)
                  ? t("calendar.weekShort", { n: w.index })
                  : " "}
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
            maxFontSizeMultiplier={LABEL_MAX_SCALE}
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
    // Seçili hafta turuncu çerçeve: Takvim'deki seçili günle aynı renk
    barSelected: { borderColor: t.colors.accent },
    fill: { width: "100%", backgroundColor: t.colors.text.secondary },
    label: { fontWeight: "700", textAlign: "center" },
    // Dar sütunda kırılmasın: etiket sütunun ortasında, gerekirse iki yana taşar
    weekLabel: { alignSelf: "center", width: LABEL_W * LABEL_MAX_SCALE },
    finish: { alignItems: "center", gap: t.space.xs },
  });
