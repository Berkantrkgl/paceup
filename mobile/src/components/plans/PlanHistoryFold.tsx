import { SymbolView } from "expo-symbols";
import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";

import { AppText } from "@/components/ui/AppText";
import { intlLocale } from "@/i18n";
import type { Program } from "@/lib/workouts";
import { useTheme } from "@/theme/ThemeContext";
import { opacity, withAlpha, type Theme } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/useThemedStyles";

import { planDates, planPercent } from "./PlanCard";

type Props = {
  plans: Program[];
  expanded: boolean;
  onToggle: () => void;
  onOpen: (p: Program) => void;
  onMore: (p: Program) => void;
};

/**
 * Sohbetin başındaki katlanmış yığın: Pacer'la kurulmuş eski planlar.
 * Kapalıyken tek satır (sayı, adlar); açılınca her plan bir liste satırı.
 */
export function PlanHistoryFold({
  plans,
  expanded,
  onToggle,
  onOpen,
  onMore,
}: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const num = new Intl.NumberFormat(intlLocale());

  return (
    <View style={!expanded && plans.length > 1 ? styles.stacked : null}>
      {!expanded && plans.length > 1 ? (
        <>
          <View style={[styles.leaf, styles.leafBack]} />
          <View style={[styles.leaf, styles.leafMid]} />
        </>
      ) : null}
      <View style={styles.group}>
        <Pressable
          onPress={onToggle}
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          accessibilityLabel={`${t("plans.history")}, ${num.format(plans.length)}`}
          accessibilityHint={
            expanded ? t("plans.historyA11yClose") : t("plans.historyA11yOpen")
          }
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}
        >
          <View style={styles.count}>
            <AppText variant="subhead" style={styles.countText}>
              {num.format(plans.length)}
            </AppText>
          </View>
          <View style={styles.text}>
            <AppText variant="headline">{t("plans.history")}</AppText>
            {!expanded ? (
              <AppText
                variant="subhead"
                color={colors.text.secondary}
                numberOfLines={1}
              >
                {plans.map((p) => p.title).join(", ")}
              </AppText>
            ) : null}
          </View>
          <SymbolView
            name={expanded ? "chevron.up" : "chevron.down"}
            size={14}
            weight="semibold"
            tintColor={colors.text.secondary}
          />
        </Pressable>

        {expanded
          ? plans.map((p) => {
              const completed = p.status === "completed";
              return (
                <Pressable
                  key={p.id}
                  onPress={() => onOpen(p)}
                  onLongPress={() => onMore(p)}
                  accessibilityRole="button"
                  accessibilityLabel={t("plans.planA11y", {
                    title: p.title,
                    status: completed
                      ? t("plans.completedTag")
                      : t("plans.archivedTag"),
                    percent: planPercent(p),
                  })}
                  accessibilityActions={[
                    { name: "longpress", label: t("plans.moreA11y") },
                  ]}
                  onAccessibilityAction={() => onMore(p)}
                  style={({ pressed }) => [
                    styles.row,
                    styles.planRow,
                    pressed && styles.pressed,
                  ]}
                >
                  <View
                    style={[
                      styles.mark,
                      completed ? styles.markDone : styles.markArchived,
                    ]}
                  >
                    <SymbolView
                      name={completed ? "checkmark" : "archivebox"}
                      size={14}
                      weight="bold"
                      tintColor={
                        completed ? colors.success : colors.text.secondary
                      }
                    />
                  </View>
                  <View style={styles.text}>
                    <AppText variant="headline">{p.title}</AppText>
                    <AppText variant="subhead" color={colors.text.secondary}>
                      {`${planDates(p, true)} · ${t("plans.weeks", {
                        count: p.duration_weeks,
                      })}`}
                    </AppText>
                  </View>
                  <AppText
                    variant="headline"
                    color={colors.text.secondary}
                    style={styles.percent}
                  >
                    {t("plans.percentValue", { value: planPercent(p) })}
                  </AppText>
                  <SymbolView
                    name="chevron.right"
                    size={14}
                    weight="semibold"
                    tintColor={colors.text.secondary}
                  />
                </Pressable>
              );
            })
          : null}
      </View>
    </View>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    // Kapalı yığın: altında iki ince yaprak, iki ton adımı — gölge yok
    stacked: { paddingBottom: t.space.sm },
    leaf: {
      position: "absolute",
      height: t.space.xl,
      borderRadius: t.radius.lg,
    },
    leafMid: {
      left: t.space.sm,
      right: t.space.sm,
      bottom: t.space.xs,
      backgroundColor: withAlpha(t.colors.surface, 0.75),
    },
    leafBack: {
      left: t.space.lg,
      right: t.space.lg,
      bottom: 0,
      backgroundColor: withAlpha(t.colors.surface, 0.45),
    },
    group: {
      backgroundColor: t.colors.surface,
      borderRadius: t.radius.lg,
      overflow: "hidden",
    },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: t.space.md,
      minHeight: 56,
      paddingHorizontal: t.space.lg,
      paddingVertical: t.space.md,
    },
    planRow: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: t.colors.border,
    },
    pressed: { backgroundColor: t.colors.surfaceVariant },
    count: {
      minWidth: t.layout.dayMark + t.space.xs,
      height: t.layout.dayMark + t.space.xs,
      borderRadius: t.radius.pill,
      paddingHorizontal: t.space.sm,
      backgroundColor: t.colors.surfaceVariant,
      alignItems: "center",
      justifyContent: "center",
    },
    countText: { fontWeight: "700", fontVariant: ["tabular-nums"] },
    text: { flex: 1, gap: t.space.xxs },
    mark: {
      width: t.layout.dayMark + t.space.xs,
      height: t.layout.dayMark + t.space.xs,
      borderRadius: (t.layout.dayMark + t.space.xs) / 2,
      alignItems: "center",
      justifyContent: "center",
    },
    markDone: { backgroundColor: withAlpha(t.colors.success, opacity.tint) },
    markArchived: { backgroundColor: t.colors.surfaceVariant },
    percent: { fontWeight: "800", fontVariant: ["tabular-nums"] },
  });
