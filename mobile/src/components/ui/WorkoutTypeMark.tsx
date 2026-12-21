import { SymbolView, type SFSymbol } from "expo-symbols";
import React from "react";
import { StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";

import { AppText } from "@/components/ui/AppText";
import { useTheme } from "@/theme/ThemeContext";
import {
  opacity,
  withAlpha,
  type Theme,
  type WorkoutType,
} from "@/theme/tokens";
import { useThemedStyles } from "@/theme/useThemedStyles";

/** Her tipin simgesi: tip hiçbir yerde yalnızca renkle ayrılmaz. */
export const WORKOUT_SYMBOL: Record<WorkoutType, SFSymbol> = {
  easy: "leaf.fill",
  tempo: "speedometer",
  interval: "bolt.fill",
  long: "infinity",
  rest: "moon.fill",
};

/** Tip etiketi: simge + ad, tipin renginde soluk zeminli hap. */
export function WorkoutTypeTag({ type }: { type: WorkoutType }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const color = colors.workout[type];
  return (
    <View
      style={[styles.tag, { backgroundColor: withAlpha(color, opacity.tag) }]}
    >
      <SymbolView
        name={WORKOUT_SYMBOL[type]}
        size={13}
        tintColor={color}
        weight="bold"
      />
      <AppText variant="footnote" color={color} style={styles.tagText}>
        {t(`workoutType.${type}`)}
      </AppText>
    </View>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    tag: {
      flexDirection: "row",
      alignItems: "center",
      alignSelf: "flex-start",
      gap: t.space.xs,
      paddingHorizontal: t.space.sm,
      paddingVertical: t.space.xs,
      borderRadius: t.radius.pill,
    },
    tagText: { fontWeight: "700" },
  });
