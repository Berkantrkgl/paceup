// Nötr bilgi hapı (seri, üyelik): Carbon Raised zemin, Ink simge ve kalın Footnote.
// Zemin ve metin hep nötr; yalnızca serinin alevi markanın turuncusunu taşır.

import { SymbolView, type SymbolViewProps } from "expo-symbols";
import React from "react";
import { StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";

import { AppText } from "@/components/ui/AppText";
import { useTheme } from "@/theme/ThemeContext";
import type { Theme } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/useThemedStyles";

export function Pill({
  label,
  symbol,
  muted = false,
  symbolColor,
}: {
  label: string;
  symbol?: SymbolViewProps["name"];
  /** Simgenin rengi; verilmezse metinle aynı */
  symbolColor?: string;
  /** İkincil bilgi: metin Ink Muted */
  muted?: boolean;
}) {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const ink = muted ? colors.text.secondary : colors.text.primary;
  return (
    <View style={styles.pill} accessible accessibilityLabel={label}>
      {symbol ? (
        <SymbolView name={symbol} size={13} tintColor={symbolColor ?? ink} />
      ) : null}
      <AppText
        variant="footnote"
        color={ink}
        style={styles.bold}
        maxFontSizeMultiplier={1.3}
      >
        {label}
      </AppText>
    </View>
  );
}

/** Seri hapı: Home'un başlığında ve Profil'de aynı. */
export function StreakPill({ count }: { count: number }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <Pill
      symbol="flame.fill"
      symbolColor={colors.accent}
      label={t("home.streak", { count })}
    />
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    pill: {
      flexDirection: "row",
      alignItems: "center",
      gap: t.space.xs,
      paddingHorizontal: t.space.md,
      paddingVertical: t.space.xs,
      borderRadius: t.radius.pill,
      backgroundColor: t.colors.surfaceVariant,
    },
    bold: { fontWeight: "700" },
  });
