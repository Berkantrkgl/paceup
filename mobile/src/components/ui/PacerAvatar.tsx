import React from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Path } from "react-native-svg";

import { useTheme } from "@/theme/ThemeContext";

import { HARE_PATH, HARE_PATH_SMALL, HARE_VIEWBOX } from "./hareMark";

/**
 * Pacer'ın işareti: logodaki tavşan, uygulama ikonu gibi turuncu disk üstünde beyaz
 * (brand/README.md → onaylı eşleşme "beyaz, turuncu zeminde").
 * (Atletizmde tempoyu tutan koşucuya "tavşan" denir.) Tavşanın geçtiği her yer markanın turuncusunu taşır.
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
          backgroundColor: colors.accent,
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
          fill={colors.text.inverse}
        />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  disc: { alignItems: "center", justifyContent: "center" },
});
