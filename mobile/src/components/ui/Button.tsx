import { SymbolView, type SFSymbol } from "expo-symbols";
import React from "react";
import {
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
  type ViewStyle,
} from "react-native";

import { useTheme } from "@/theme/ThemeContext";
import type { Theme } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/useThemedStyles";

import { AppText } from "./AppText";
import { PaceSpinner } from "./PaceSpinner";

/** Bu yazı ölçeğinden sonra düğme simgesi gösterilmez (AX1 ve üstü). */
const ICON_MAX_FONT_SCALE = 1.6;

type Props = {
  label: string;
  onPress: () => void;
  /** primary: turuncu dolgu (ekranda bir tane). secondary: yüzey rengi. */
  kind?: "primary" | "secondary";
  icon?: SFSymbol;
  loading?: boolean;
  disabled?: boolean;
  style?: ViewStyle;
  accessibilityHint?: string;
};

export function Button({
  label,
  onPress,
  kind = "primary",
  icon,
  loading,
  disabled,
  style,
  accessibilityHint,
}: Props) {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const inactive = disabled || loading;
  // Erişilebilirlik boylarında etiket satıra bölünür: simge ayrı düşmesin, gizlenir
  const { fontScale } = useWindowDimensions();
  const showIcon = !!icon && fontScale < ICON_MAX_FONT_SCALE;
  // Devre dışı birincil düğme soluk turuncu olmaz: nötr dolgu, sönük metin
  const fg =
    kind === "primary"
      ? disabled
        ? colors.text.disabled
        : colors.white
      : colors.text.primary;

  return (
    <Pressable
      onPress={onPress}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      style={({ pressed }) => [
        styles.base,
        kind === "primary" ? styles.primary : styles.secondary,
        pressed && styles.pressed,
        disabled && (kind === "primary" ? styles.primaryOff : styles.disabled),
        style,
      ]}
    >
      {loading ? (
        <PaceSpinner color={fg} accessibilityLabel={label} />
      ) : (
        <View style={styles.row}>
          {showIcon ? (
            <SymbolView
              name={icon!}
              size={18}
              tintColor={fg}
              weight="semibold"
            />
          ) : null}
          <AppText variant="headline" color={fg} style={styles.label}>
            {label}
          </AppText>
        </View>
      )}
    </Pressable>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    base: {
      minHeight: 50,
      borderRadius: t.radius.md,
      paddingHorizontal: t.space.lg,
      paddingVertical: t.space.md,
      alignItems: "center",
      justifyContent: "center",
    },
    primary: { backgroundColor: t.colors.accent },
    secondary: {
      backgroundColor: t.colors.surfaceVariant,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: t.colors.borderStrong,
    },
    pressed: { opacity: 0.8 },
    disabled: { opacity: 0.45 },
    primaryOff: { backgroundColor: t.colors.surfaceVariant },
    // Büyük yazıda etiket satıra bölünürse simgeyle birlikte ortada kalır
    row: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: t.space.sm,
    },
    label: { flexShrink: 1, textAlign: "center" },
  });
