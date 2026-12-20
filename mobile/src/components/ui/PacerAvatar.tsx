import React from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Path } from "react-native-svg";

import { useTheme } from "@/theme/ThemeContext";

import { HARE_PATH, HARE_PATH_SMALL, HARE_VIEWBOX } from "./hareMark";

/**
 * Pacer'ın işareti: logodaki tavşan, beyaz disk üstünde koyu.
 * (Atletizmde tempoyu tutan koşucuya "tavşan" denir.)
 * Turuncu değil: turuncu yalnızca aksiyonlar için.
 */
export const PACER_AVATAR_SIZE = 28;

export function PacerAvatar({ size = PACER_AVATAR_SIZE }: { size?: number }) {
  const { colors } = useTheme();
  const mark = size * 0.78;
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
      <Svg
        width={mark}
        height={mark}
        viewBox={`0 0 ${HARE_VIEWBOX} ${HARE_VIEWBOX}`}
      >
        <Path
          d={size <= 40 ? HARE_PATH_SMALL : HARE_PATH}
          fill={colors.background}
        />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  disc: { alignItems: "center", justifyContent: "center" },
});
