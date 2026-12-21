// Pacer'ın sohbette sorduğu formların ortak parçaları: kart, liste satırları,
// alttaki düğmeler ve seçiciler için sayfa sayfası (page sheet).

import React from "react";
import { StyleSheet, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";

import { AppText } from "@/components/ui/AppText";
import { useTheme } from "@/theme/ThemeContext";
import type { Theme } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/useThemedStyles";

// ─── Kart ───────────────────────────────────────────────────

/**
 * Bir soru kartı: başlık (ve varsa adım), açıklama, içerik, altta düğmeler.
 * Yanıtlanınca kart sohbetten kalkar, yerine kullanıcının yanıt balonu gelir.
 */
export function QuestionCard({
  title,
  body,
  step,
  children,
  footer,
}: {
  title: string;
  body?: string;
  /** "1/3" gibi */
  step?: string;
  children?: React.ReactNode;
  footer?: React.ReactNode;
}) {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <View style={styles.headRow}>
          <AppText
            variant="title3"
            accessibilityRole="header"
            style={styles.title}
          >
            {title}
          </AppText>
          {step ? (
            <AppText
              variant="footnote"
              color={colors.text.secondary}
              style={styles.step}
            >
              {step}
            </AppText>
          ) : null}
        </View>
        {body ? (
          <AppText variant="subhead" color={colors.text.secondary}>
            {body}
          </AppText>
        ) : null}
      </View>
      {children}
      {footer ? <View style={styles.footer}>{footer}</View> : null}
    </View>
  );
}

/** Adımlı formda içerik değişince yumuşak geçiş. */
export function StepFade({
  id,
  children,
}: {
  id: string | number;
  children: React.ReactNode;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <Animated.View
      key={id}
      entering={FadeIn.duration(200)}
      style={styles.stepBody}
    >
      {children}
    </Animated.View>
  );
}

// Liste satırları ve seçici sayfası Profil'le ortak: ui/List'te durur.
export {
  ChoiceRow,
  DateRow,
  PickerSheet,
  RowGroup,
  ValueRow,
} from "@/components/ui/List";

// ─── Stiller ────────────────────────────────────────────────

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    card: {
      backgroundColor: t.colors.surface,
      borderRadius: t.radius.xl,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: t.colors.borderStrong,
      padding: t.space.lg,
      gap: t.space.lg,
    },
    head: { gap: t.space.xs },
    headRow: { flexDirection: "row", alignItems: "baseline", gap: t.space.sm },
    title: { flex: 1 },
    step: { fontWeight: "600", fontVariant: ["tabular-nums"] },
    stepBody: { gap: t.space.lg },
    footer: { flexDirection: "row", gap: t.space.sm },
  });
