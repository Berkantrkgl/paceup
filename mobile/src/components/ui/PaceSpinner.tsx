import React, { useEffect } from "react";
import { StyleProp, View, ViewStyle } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import Svg, { Ellipse, Path } from "react-native-svg";
import { useTranslation } from "react-i18next";

import { useTheme } from "@/theme/ThemeContext";

import {
  HARE_BASELINE,
  HARE_HEAD_CX,
  HARE_PATH,
  HARE_PATH_SMALL,
  HARE_VIEWBOX,
} from "./hareMark";

/**
 * PaceUp'ın yükleniyor göstergesi: logodaki tavşan (Pacer) yerinde zıplar.
 * ActivityIndicator'ın yerine birebir geçer: size "small" | "large" | sayı, color.
 *
 * - small (20 pt): buton içi, satır içi. Küçük boy kesimi, gölge yok.
 * - large (44 pt): kart / bölüm içi yükleyiciler.
 * - screen (120 pt): açılış ve ekran yüklemesi; app.config.js'teki splash genişliğiyle aynı,
 *   böylece açılış ekranından sonraki yüklemelerde tavşan aynı boyda kalır.
 * - Hareketi azalt açıkken zıplamaz, yalnızca yavaşça soluklaşıp parlar.
 */
const SIZES = { small: 20, large: 44, screen: 120 } as const;
const SMALL_CUT_MAX = 24; // bu boyun altında küçük boy kesimi
const HOP_MS = 300; // yukarı + aşağı = bir sıçrama ~0.6 sn
const SQUASH_MS = 90;

export type PaceSpinnerProps = {
  size?: keyof typeof SIZES | number;
  color?: string;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
};

export function PaceSpinner({
  size = "small",
  color,
  style,
  accessibilityLabel,
}: PaceSpinnerProps) {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const reduceMotion = useReducedMotion();

  const px = typeof size === "number" ? size : SIZES[size];
  const fill = color ?? colors.accent;
  const smallCut = px <= SMALL_CUT_MAX;
  const withShadow = !smallCut;
  const hop = px * 0.16; // zıplama yüksekliği

  // 0 = yerde, 1 = tepede
  const lift = useSharedValue(0);
  // 0 = normal, 1 = iniş anında ezilme
  const squash = useSharedValue(0);
  const pulse = useSharedValue(1);

  useEffect(() => {
    if (reduceMotion) {
      pulse.value = withRepeat(
        withTiming(0.45, { duration: 700, easing: Easing.inOut(Easing.sin) }),
        -1,
        true,
      );
      return;
    }
    lift.value = withRepeat(
      withSequence(
        withTiming(1, { duration: HOP_MS, easing: Easing.out(Easing.quad) }),
        withTiming(0, { duration: HOP_MS, easing: Easing.in(Easing.quad) }),
        withTiming(0, { duration: SQUASH_MS }),
      ),
      -1,
    );
    squash.value = withRepeat(
      withSequence(
        withTiming(0, { duration: HOP_MS * 2 }),
        withTiming(1, { duration: SQUASH_MS / 2 }),
        withTiming(0, { duration: SQUASH_MS / 2 }),
      ),
      -1,
    );
  }, [reduceMotion, lift, squash, pulse]);

  // Ölçek dönüşümü tavşanın tabanından (kafanın alt kenarı) yapılsın diye
  // önce tabana kaydır, ölçekle, geri kaydır.
  const base = (HARE_BASELINE / HARE_VIEWBOX - 0.5) * px;
  const hareStyle = useAnimatedStyle(() => ({
    opacity: pulse.value,
    transform: [
      { translateY: -lift.value * hop },
      { translateY: base },
      { scaleX: 1 + squash.value * 0.08 },
      { scaleY: 1 - squash.value * 0.1 },
      { translateY: -base },
    ],
  }));
  const shadowStyle = useAnimatedStyle(() => ({
    opacity: (0.28 - lift.value * 0.14) * pulse.value,
    transform: [{ scaleX: 1 - lift.value * 0.35 }],
  }));

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel ?? t("common.loading")}
      style={[{ alignItems: "center", justifyContent: "center" }, style]}
    >
      <View style={{ width: px, height: px }}>
        {withShadow && (
          <Animated.View
            style={[
              { position: "absolute", left: 0, top: 0, width: px, height: px },
              shadowStyle,
            ]}
          >
            <Svg
              width={px}
              height={px}
              viewBox={`0 0 ${HARE_VIEWBOX} ${HARE_VIEWBOX}`}
            >
              <Ellipse
                cx={HARE_HEAD_CX}
                cy={HARE_BASELINE + 14}
                rx={52}
                ry={8}
                fill={fill}
              />
            </Svg>
          </Animated.View>
        )}
        <Animated.View style={hareStyle}>
          <Svg
            width={px}
            height={px}
            viewBox={`0 0 ${HARE_VIEWBOX} ${HARE_VIEWBOX}`}
          >
            <Path d={smallCut ? HARE_PATH_SMALL : HARE_PATH} fill={fill} />
          </Svg>
        </Animated.View>
      </View>
    </View>
  );
}
