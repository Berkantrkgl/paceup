// Pacer'ın kenar çubuğu (modern sohbet uygulamaları gibi): soldan kayar, varsayılan kapalı.
// Üstte Yeni sohbet; Planlar (aktif plan başta) ve önceki Sohbetler. Sekme çubuğunun da
// üstüne gelir; karartmaya dokununca ya da sola sürükleyince kapanır.

import { SymbolView } from "expo-symbols";
import React, { useEffect, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import {
  Gesture,
  GestureDetector,
  GestureHandlerRootView,
} from "react-native-gesture-handler";
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";

import { AppText } from "@/components/ui/AppText";
import type { ConversationSummary } from "@/lib/conversations";
import type { Program } from "@/lib/workouts";
import { useTheme } from "@/theme/ThemeContext";
import type { Theme } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/useThemedStyles";

import { ChatRow, PlanRow, SectionLabel } from "./HistoryRows";

const MAX_WIDTH = 360;
const EASE = Easing.bezier(0.25, 1, 0.5, 1); // ease-out-quart (tokens.motion)

type Props = {
  visible: boolean;
  onClose: () => void;
  /** Modal tamamen kaldırıldıktan sonra (iOS onDismiss): bekleyen gezinme burada yapılır.
   *  Kapanırken sayfa açılırsa saydam modal üstte kalıp dokunuşları (geri tuşu) yutuyordu. */
  onClosed?: () => void;
  /** Aktif plan dahil bütün planlar */
  programs: Program[];
  conversations: ConversationSummary[];
  onNewChat: () => void;
  onOpenPlan: (p: Program) => void;
  onPlanMore: (p: Program) => void;
  onOpenChat: (c: ConversationSummary) => void;
  onChatMore: (c: ConversationSummary) => void;
};

export function PacerSidebar({
  visible,
  onClose,
  onClosed,
  programs,
  conversations,
  onNewChat,
  onOpenPlan,
  onPlanMore,
  onOpenChat,
  onChatMore,
}: Props) {
  const { t } = useTranslation();
  const { colors, theme } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const { width: screenW } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const width = Math.min(screenW * 0.85, MAX_WIDTH);

  const [mounted, setMounted] = useState(visible);
  const progress = useSharedValue(0);

  useEffect(() => {
    if (visible) {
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
  }, [visible]);

  // Sola sürükleyince kapanır (parmağı izler, bırakınca karar verir)
  const pan = Gesture.Pan()
    .activeOffsetX(-12)
    .failOffsetY([-14, 14])
    .onUpdate((e) => {
      progress.value = Math.min(1, Math.max(0, 1 + e.translationX / width));
    })
    .onEnd((e) => {
      if (e.translationX < -width * 0.3 || e.velocityX < -600) {
        runOnJS(onClose)();
      } else {
        progress.value = withTiming(1, { duration: 150, easing: EASE });
      }
    });

  const panelStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: (progress.value - 1) * width }],
  }));
  const scrimStyle = useAnimatedStyle(() => ({ opacity: progress.value }));

  const sorted = [...programs].sort((a, b) =>
    a.status === "active"
      ? -1
      : b.status === "active"
        ? 1
        : b.start_date.localeCompare(a.start_date),
  );
  const planTitle = (id: string | null) =>
    id ? programs.find((p) => p.id === id)?.title : undefined;

  return (
    <Modal
      visible={mounted}
      onDismiss={onClosed}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <GestureHandlerRootView style={styles.fill}>
        <Animated.View
          style={[StyleSheet.absoluteFill, styles.scrim, scrimStyle]}
        >
          <Pressable
            style={styles.fill}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel={t("plans.sidebarClose")}
          />
        </Animated.View>

        <GestureDetector gesture={pan}>
          <Animated.View
            style={[
              styles.panel,
              { width, paddingTop: insets.top },
              panelStyle,
            ]}
            accessibilityViewIsModal
          >
            <ScrollView
              contentContainerStyle={{
                paddingBottom: insets.bottom + theme.space.xl,
              }}
              showsVerticalScrollIndicator={false}
            >
              <View style={styles.head}>
                <AppText
                  variant="title2"
                  style={styles.title}
                  accessibilityRole="header"
                >
                  {t("plans.historyAll")}
                </AppText>
              </View>

              <Pressable
                onPress={onNewChat}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.newChat,
                  pressed && styles.pressed,
                ]}
              >
                <SymbolView
                  name="square.and.pencil"
                  size={18}
                  weight="semibold"
                  tintColor={colors.text.primary}
                />
                <AppText variant="headline">{t("plans.newChat")}</AppText>
              </Pressable>

              <SectionLabel>{t("plans.historyPlans")}</SectionLabel>
              {sorted.length ? (
                sorted.map((p) => (
                  <PlanRow
                    key={p.id}
                    program={p}
                    onPress={() => onOpenPlan(p)}
                    onLongPress={() => onPlanMore(p)}
                  />
                ))
              ) : (
                <AppText
                  variant="subhead"
                  color={colors.text.secondary}
                  style={styles.empty}
                >
                  {t("plans.sidebarNoPlans")}
                </AppText>
              )}

              <SectionLabel>{t("plans.historyChats")}</SectionLabel>
              {conversations.length ? (
                conversations.map((c) => (
                  <ChatRow
                    key={c.id}
                    conversation={c}
                    planTitle={planTitle(c.program_id)}
                    onPress={() => onOpenChat(c)}
                    onLongPress={() => onChatMore(c)}
                  />
                ))
              ) : (
                <AppText
                  variant="subhead"
                  color={colors.text.secondary}
                  style={styles.empty}
                >
                  {t("plans.sidebarNoChats")}
                </AppText>
              )}
            </ScrollView>
          </Animated.View>
        </GestureDetector>
      </GestureHandlerRootView>
    </Modal>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    fill: { flex: 1 },
    scrim: { backgroundColor: t.colors.overlay },
    panel: {
      position: "absolute",
      top: 0,
      bottom: 0,
      left: 0,
      backgroundColor: t.colors.surface,
      borderRightWidth: StyleSheet.hairlineWidth,
      borderRightColor: t.colors.borderStrong,
    },
    head: {
      paddingHorizontal: t.space.lg,
      paddingTop: t.space.lg,
      paddingBottom: t.space.md,
    },
    title: { fontWeight: "700" },
    newChat: {
      flexDirection: "row",
      alignItems: "center",
      gap: t.space.md,
      minHeight: t.layout.minTouch + t.space.sm,
      paddingHorizontal: t.space.lg,
      marginHorizontal: t.space.sm,
      borderRadius: t.radius.md,
      backgroundColor: t.colors.surfaceVariant,
    },
    pressed: { backgroundColor: t.colors.borderStrong },
    empty: { paddingHorizontal: t.space.lg, paddingVertical: t.space.xs },
  });
