// Pacer'la sohbet hakkı: ücretsizde kalan yüzde, ince çubuk ve tek turuncu düğme;
// Premium'da "Sınırsız" ve düğme yok. Sakin: rengi uyarıya dönmez, yalnızca cümlesi değişir.

import React from "react";
import { StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";

import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { intlLocale } from "@/i18n";
import { useTheme } from "@/theme/ThemeContext";
import type { Theme } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/useThemedStyles";

export function AllowanceCard({
  ratio,
  low,
  onPremium,
}: {
  /** Kalan hakkın oranı (0–1); null = Premium, sınırsız */
  ratio: number | null;
  low: boolean;
  onPremium: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);

  if (ratio === null) {
    return (
      <View style={styles.card}>
        <View
          style={styles.head}
          accessible
          accessibilityLabel={`${t("profile.allowancePremiumTitle")}, ${t("profile.unlimited")}`}
        >
          <AppText variant="headline" style={styles.title}>
            {t("profile.allowancePremiumTitle")}
          </AppText>
          <AppText variant="headline" style={styles.heavy}>
            {t("profile.unlimited")}
          </AppText>
        </View>
        <AppText variant="subhead" color={colors.text.secondary}>
          {t("profile.allowancePremiumBody")}
        </AppText>
      </View>
    );
  }

  const percent = new Intl.NumberFormat(intlLocale(), {
    style: "percent",
    maximumFractionDigits: 0,
  }).format(ratio);
  const body =
    ratio <= 0
      ? t("profile.allowanceEmpty")
      : low
        ? t("profile.allowanceLow")
        : t("profile.allowanceBody");

  return (
    <View style={styles.card}>
      <View
        style={styles.head}
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={t("profile.allowanceTitle")}
        accessibilityValue={{ text: t("profile.allowanceLeft", { percent }) }}
      >
        <AppText variant="headline" style={styles.title}>
          {t("profile.allowanceTitle")}
        </AppText>
        <AppText variant="title2" style={styles.heavy}>
          {percent}
        </AppText>
      </View>
      <AppText variant="subhead" color={colors.text.secondary}>
        {body}
      </AppText>
      <View style={styles.track} importantForAccessibility="no">
        <View style={[styles.fill, { width: `${Math.round(ratio * 100)}%` }]} />
      </View>
      <Button
        label={t("profile.goPremium")}
        icon="sparkles"
        onPress={onPremium}
        style={styles.button}
      />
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
      padding: t.space.lg,
      gap: t.space.xs,
    },
    head: {
      flexDirection: "row",
      alignItems: "baseline",
      gap: t.space.sm,
    },
    title: { flex: 1 },
    heavy: { fontWeight: "800", fontVariant: ["tabular-nums"] },
    track: {
      height: t.layout.progressTrack,
      borderRadius: t.radius.pill,
      backgroundColor: t.colors.surfaceVariant,
      overflow: "hidden",
      marginTop: t.space.sm,
    },
    fill: {
      height: "100%",
      borderRadius: t.radius.pill,
      backgroundColor: t.colors.text.primary,
    },
    button: { marginTop: t.space.md },
  });
