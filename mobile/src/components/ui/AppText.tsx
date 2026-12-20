import React from "react";
import { Text, type TextProps } from "react-native";

import { useTheme } from "@/theme/ThemeContext";
import { typeMaxScale, type TypeStyle } from "@/theme/tokens";

type Props = TextProps & {
  /** tokens.ts yazı ölçeğinden bir stil (iOS metin stilleri). */
  variant?: TypeStyle;
  /** Verilmezse birincil metin rengi. */
  color?: string;
};

/**
 * Uygulamanın metin bileşeni: yazı ölçeğini ve Dynamic Type sınırını tek yerden uygular.
 * Ekranlarda düz <Text> yerine bu kullanılır.
 */
export function AppText({ variant = "body", color, style, ...rest }: Props) {
  const { theme } = useTheme();
  return (
    <Text
      maxFontSizeMultiplier={typeMaxScale[variant]}
      {...rest}
      style={[
        theme.type[variant],
        { color: color ?? theme.colors.text.primary },
        style,
      ]}
    />
  );
}
