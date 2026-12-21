import React from "react";
import { Pressable, StyleSheet } from "react-native";

import { useTheme } from "@/theme/ThemeContext";
import type { Theme } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/useThemedStyles";

import { AppText } from "./AppText";

type Props = {
  label: string;
  onPress: () => void;
  accessibilityHint?: string;
  /**
   * Seçim chip'i olarak kullanılırsa: seçili olan mürekkeple dolar (hafta şeridindeki
   * seçili günle aynı ters çevirme). Verilmezse düz aksiyon chip'i.
   */
  selected?: boolean;
};

/** Hap biçimli ikincil aksiyon (ör. koça hazır soru) ya da seçim. */
export function Chip({ label, onPress, accessibilityHint, selected }: Props) {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const selectable = selected !== undefined;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={selectable ? "radio" : "button"}
      accessibilityState={selectable ? { selected } : undefined}
      accessibilityHint={accessibilityHint}
      hitSlop={4}
      style={({ pressed }) => [
        styles.chip,
        selected && styles.selected,
        pressed && !selected && styles.pressed,
      ]}
    >
      <AppText
        variant="subhead"
        color={selected ? colors.background : undefined}
        style={styles.label}
      >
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
    selected: {
      backgroundColor: t.colors.text.primary,
      borderColor: t.colors.text.primary,
    },
    pressed: { backgroundColor: t.colors.surfaceVariant },
    label: { fontWeight: "600" },
  });
