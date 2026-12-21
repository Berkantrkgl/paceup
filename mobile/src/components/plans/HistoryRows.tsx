// Kenar çubuğundaki satırlar: bir plan (aktif ya da geçmiş) ve önceki bir sohbet.
// Yığın tasarımının satırları; DESIGN.md → "Pacer kenar çubuğu".

import { SymbolView } from "expo-symbols";
import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";

import { AppText } from "@/components/ui/AppText";
import { intlLocale } from "@/i18n";
import type { ConversationSummary } from "@/lib/conversations";
import type { Program } from "@/lib/workouts";
import { useTheme } from "@/theme/ThemeContext";
import { opacity, withAlpha, type Theme } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/useThemedStyles";

import { planDates, planPercent } from "./PlanCard";

export function SectionLabel({ children }: { children: string }) {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  return (
    <AppText
      variant="footnote"
      color={colors.text.secondary}
      style={styles.section}
      accessibilityRole="header"
    >
      {children}
    </AppText>
  );
}

export function PlanRow({
  program,
  onPress,
  onLongPress,
}: {
  program: Program;
  onPress: () => void;
  onLongPress: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const active = program.status === "active";
  const completed = program.status === "completed";
  const status = active
    ? t("plans.activeShort")
    : completed
      ? t("plans.completedTag")
      : t("plans.archivedTag");
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      accessibilityRole="button"
      accessibilityLabel={t("plans.planA11y", {
        title: program.title,
        status,
        percent: planPercent(program),
      })}
      accessibilityActions={[{ name: "longpress", label: t("plans.moreA11y") }]}
      onAccessibilityAction={onLongPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <View
        style={[
          styles.mark,
          active
            ? styles.markActive
            : completed
              ? styles.markDone
              : styles.markArchived,
        ]}
      >
        <SymbolView
          name={active ? "figure.run" : completed ? "checkmark" : "archivebox"}
          size={14}
          weight="bold"
          tintColor={
            active
              ? colors.background
              : completed
                ? colors.success
                : colors.text.secondary
          }
        />
      </View>
      <View style={styles.text}>
        <AppText variant="headline" numberOfLines={2}>
          {program.title}
        </AppText>
        <AppText variant="subhead" color={colors.text.secondary}>
          {active
            ? `${t("plans.activeShort")} · ${planDates(program, true)}`
            : planDates(program, true)}
        </AppText>
      </View>
      <AppText
        variant="subhead"
        color={colors.text.secondary}
        style={styles.percent}
      >
        {t("plans.percentValue", { value: planPercent(program) })}
      </AppText>
    </Pressable>
  );
}

export function ChatRow({
  conversation,
  planTitle,
  onPress,
  onLongPress,
}: {
  conversation: ConversationSummary;
  planTitle?: string;
  onPress: () => void;
  onLongPress: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const date = new Intl.DateTimeFormat(intlLocale(), {
    day: "numeric",
    month: "short",
  }).format(new Date(conversation.last_message_at));
  const name = conversation.title || t("plans.chatUntitled");
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      accessibilityRole="button"
      accessibilityLabel={t("plans.chatA11y", { title: name, date })}
      accessibilityActions={[
        { name: "longpress", label: t("plans.chatMoreA11y") },
      ]}
      onAccessibilityAction={onLongPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <View style={styles.text}>
        <AppText variant="body" numberOfLines={2}>
          {name}
        </AppText>
        {/* Tarih grubun başlığında; satırda yalnızca kurulan plan (varsa) */}
        {planTitle ? (
          <AppText
            variant="footnote"
            color={colors.text.secondary}
            numberOfLines={1}
          >
            {planTitle}
          </AppText>
        ) : null}
      </View>
    </Pressable>
  );
}

const MARK = 30;

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    section: {
      fontWeight: "600",
      paddingHorizontal: t.space.lg,
      paddingTop: t.space.xl,
      paddingBottom: t.space.sm,
    },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: t.space.md,
      minHeight: t.layout.minTouch + t.space.sm,
      paddingHorizontal: t.space.lg,
      paddingVertical: t.space.sm,
      borderRadius: t.radius.md,
      marginHorizontal: t.space.sm,
    },
    pressed: { backgroundColor: t.colors.surfaceVariant },
    text: { flex: 1, gap: t.space.xxs },
    mark: {
      width: MARK,
      height: MARK,
      borderRadius: MARK / 2,
      alignItems: "center",
      justifyContent: "center",
    },
    markActive: { backgroundColor: t.colors.text.primary },
    markDone: { backgroundColor: withAlpha(t.colors.success, opacity.tint) },
    markArchived: { backgroundColor: t.colors.surfaceVariant },
    percent: { fontWeight: "700", fontVariant: ["tabular-nums"] },
  });
