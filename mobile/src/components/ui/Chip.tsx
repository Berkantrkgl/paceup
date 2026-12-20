import React from "react";
import { Pressable, StyleSheet } from "react-native";

import type { Theme } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/useThemedStyles";

import { AppText } from "./AppText";

type Props = {
  label: string;
  onPress: () => void;
  accessibilityHint?: string;
};

/** Hap biçimli ikincil aksiyon (ör. koça hazır soru). */
export function Chip({ label, onPress, accessibilityHint }: Props) {
  const styles = useThemedStyles(makeStyles);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityHint={accessibilityHint}
      hitSlop={4}
      style={({ pressed }) => [styles.chip, pressed && styles.pressed]}
    >
      <AppText variant="subhead" style={styles.label}>
        {label}
      </AppText>
    </Pressable>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    chip: {
      minHeight: 40,
      justifyContent: "center",
      paddingHorizontal: t.space.lg,
      paddingVertical: t.space.sm,
      borderRadius: t.radius.pill,
      backgroundColor: t.colors.surface,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: t.colors.borderStrong,
    },
    pressed: { backgroundColor: t.colors.surfaceVariant },
    label: { fontWeight: "600" },
  });
