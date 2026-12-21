import React, { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated";

import type { PlanWeek } from "@/lib/plan";
import { useTheme } from "@/theme/ThemeContext";
import { motion, type Theme } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/useThemedStyles";

type Props = {
  weeks: PlanWeek[];
  currentWeek: number | null;
  /** Pacer planı yeni kurduysa çubuklar bir kez soldan sağa büyür. */
  growIn?: boolean;
};

const STAGGER_MS = 35;
const ease = Easing.bezier(...motion.easing);

/**
 * Planın şekli, sohbet kartı boyunda: Takvim'in hacim grafiğiyle aynı dil
 * (planlanan içi boş, yapılan dolu, bu hafta mürekkep çerçeveli), etiketsiz.
 * Dokunulmaz; kartın tamamı planı açar.
 */
export function PlanBars({ weeks, currentWeek, growIn }: Props) {
  const { theme } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const reduced = useReducedMotion();
  const max = Math.max(1, ...weeks.map((w) => w.plannedKm));

  return (
    <View style={styles.plot} importantForAccessibility="no-hide-descendants">
      {weeks.map((w, i) => {
        const height = Math.max(
          theme.space.xs,
          (w.plannedKm / max) * theme.layout.planBar,
        );
        const done = w.plannedKm ? Math.min(1, w.doneKm / w.plannedKm) : 0;
        return (
          <Bar
            key={w.index}
            height={height}
            done={done}
            current={w.index === currentWeek}
            delay={growIn && !reduced ? i * STAGGER_MS : -1}
          />
        );
      })}
    </View>
  );
}

function Bar({
  height,
  done,
  current,
  delay,
}: {
  height: number;
  done: number;
  current: boolean;
  /** -1: canlandırma yok */
  delay: number;
}) {
  const styles = useThemedStyles(makeStyles);
  const grow = useSharedValue(delay < 0 ? 1 : 0);

  useEffect(() => {
    if (delay < 0) return;
    grow.value = withDelay(
      delay,
      withTiming(1, { duration: motion.duration.slow, easing: ease }),
    );
  }, [delay, grow]);

  const animated = useAnimatedStyle(() => ({ height: height * grow.value }));

  return (
    <View style={[styles.slot, { height }]}>
      <Animated.View style={[styles.bar, current && styles.current, animated]}>
        <View style={[styles.fill, { height: `${done * 100}%` }]} />
      </Animated.View>
    </View>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    plot: {
      flexDirection: "row",
      alignItems: "flex-end",
      gap: t.space.xs,
      height: t.layout.planBar,
    },
    slot: { flex: 1, justifyContent: "flex-end" },
    bar: {
      borderRadius: t.radius.sm - t.space.xxs,
      borderWidth: 1.5,
      borderColor: t.colors.borderStrong,
      justifyContent: "flex-end",
      overflow: "hidden",
    },
    current: { borderColor: t.colors.text.primary },
    fill: { width: "100%", backgroundColor: t.colors.text.secondary },
  });
