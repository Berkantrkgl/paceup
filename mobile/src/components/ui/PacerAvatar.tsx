import React from "react";
import { StyleSheet, View } from "react-native";

import { useTheme } from "@/theme/ThemeContext";

import { AppText } from "./AppText";

/**
 * Pacer'ın işareti. Yeni logo gelene kadar beyaz disk üstünde kalın "P".
 * Turuncu değil: turuncu yalnızca aksiyonlar için.
 */
export const PACER_AVATAR_SIZE = 28;

export function PacerAvatar({ size = PACER_AVATAR_SIZE }: { size?: number }) {
  const { colors } = useTheme();
  return (
    <View
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={[
        styles.disc,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: colors.text.primary,
        },
      ]}
    >
      <AppText
        variant="headline"
        color={colors.background}
        allowFontScaling={false}
        style={{
          fontSize: size * 0.52,
          lineHeight: size * 0.62,
          fontWeight: "900",
        }}
      >
        P
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  disc: { alignItems: "center", justifyContent: "center" },
});
