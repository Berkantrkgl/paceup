// Alttan açılan seçenek menüsü: ActionSheetIOS'un yerine. iOS 26'nın kendi menüsü ekranın ortasında
// içeriği kadar dar bir kutu açıyor; bu menü tam genişlikte, klasik iOS düzeninde: başlık ve
// seçenekler bir grupta, Vazgeç ayrı grupta. Sekme çubuğunun da üstüne gelir.

import React, { useEffect, useRef, useState } from "react";
import { Modal, Pressable, StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { initialWindowMetrics } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";

import { AppText } from "@/components/ui/AppText";
import { useTheme } from "@/theme/ThemeContext";
import { motion, type Theme } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/useThemedStyles";

const EASE = Easing.bezier(...motion.easing);

export type MenuAction = {
  label: string;
  onPress: () => void;
  destructive?: boolean;
};

export type MenuSpec = {
  title?: string;
  actions: MenuAction[];
  /** Vazgeç ya da dışarı dokunma */
  onCancel?: () => void;
};

/**
 * `menu` dolunca açılır, seçimden sonra `onClose` ile boşaltılır. Seçilen eylem menü tamamen
 * kalktıktan sonra (onDismiss) çalışır: kapanırken sayfa açılırsa saydam modal üstte kalıp
 * dokunuşları yutuyordu (kenar çubuğunda yaşandı).
 */
export function ActionMenu({
  menu,
  onClose,
}: {
  menu: MenuSpec | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { colors, theme } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const reducedMotion = useReducedMotion();

  // Kapanış animasyonu sürerken içerik kaybolmasın diye son menü tutulur
  const [shown, setShown] = useState<MenuSpec | null>(menu);
  const [mounted, setMounted] = useState(false);
  const pending = useRef<(() => void) | null>(null);
  const progress = useSharedValue(0);
  const [panelH, setPanelH] = useState(400);

  useEffect(() => {
    if (menu) {
      setShown(menu);
      setMounted(true);
      progress.value = withTiming(1, {
        duration: reducedMotion ? 0 : theme.motion.duration.base,
        easing: EASE,
      });
    } else if (mounted) {
      progress.value = withTiming(
        0,
        {
          duration: reducedMotion ? 0 : theme.motion.duration.fast + 50,
          easing: EASE,
        },
        (done) => {
          if (done) runOnJS(setMounted)(false);
        },
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [menu]);

  const choose = (fn?: () => void) => {
    pending.current = fn ?? null;
    onClose();
  };
  const onDismiss = () => {
    const fn = pending.current;
    pending.current = null;
    fn?.();
  };

  const panelStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: (1 - progress.value) * panelH }],
  }));
  const scrimStyle = useAnimatedStyle(() => ({ opacity: progress.value }));

  // Sekme sayfalarında useSafeAreaInsets sekme çubuğunu da sayar; burada yalnızca ev çizgisi gerekir
  const bottom = initialWindowMetrics?.insets.bottom ?? 0;

  return (
    <Modal
      visible={mounted}
      onDismiss={onDismiss}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={() => choose(shown?.onCancel)}
    >
      <View style={styles.root}>
        <Animated.View
          style={[StyleSheet.absoluteFill, styles.scrim, scrimStyle]}
        >
          <Pressable
            style={styles.fill}
            onPress={() => choose(shown?.onCancel)}
            accessibilityRole="button"
            accessibilityLabel={t("common.cancel")}
          />
        </Animated.View>

        <Animated.View
          onLayout={(e) => setPanelH(e.nativeEvent.layout.height + bottom)}
          style={[
            styles.panel,
            { paddingBottom: bottom + theme.space.sm },
            panelStyle,
          ]}
          accessibilityViewIsModal
        >
          <View style={styles.group}>
            {shown?.title ? (
              <AppText
                variant="footnote"
                color={colors.text.secondary}
                style={styles.title}
                numberOfLines={2}
              >
                {shown.title}
              </AppText>
            ) : null}
            {shown?.actions.map((a, i) => (
              <Pressable
                key={a.label}
                onPress={() => choose(a.onPress)}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.row,
                  (i > 0 || !!shown.title) && styles.divider,
                  pressed && styles.pressed,
                ]}
              >
                <AppText
                  variant="body"
                  color={a.destructive ? colors.danger : colors.text.primary}
                  numberOfLines={1}
                >
                  {a.label}
                </AppText>
              </Pressable>
            ))}
          </View>

          <Pressable
            onPress={() => choose(shown?.onCancel)}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.group,
              styles.row,
              pressed && styles.pressed,
            ]}
          >
            <AppText variant="body" style={styles.cancel}>
              {t("common.cancel")}
            </AppText>
          </Pressable>
        </Animated.View>
      </View>
    </Modal>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    root: { flex: 1, justifyContent: "flex-end" },
    fill: { flex: 1 },
    scrim: { backgroundColor: t.colors.overlay },
    panel: {
      paddingHorizontal: t.space.sm,
      gap: t.space.sm,
    },
    group: {
      backgroundColor: t.colors.surface,
      borderRadius: t.radius.lg,
      overflow: "hidden",
    },
    title: {
      textAlign: "center",
      fontWeight: "600",
      paddingHorizontal: t.space.lg,
      paddingVertical: t.space.md + t.space.xxs,
    },
    row: {
      minHeight: t.layout.minTouch + t.space.md,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: t.space.lg,
    },
    divider: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: t.colors.border,
    },
    pressed: { backgroundColor: t.colors.surfaceVariant },
    cancel: { fontWeight: "600" },
  });
