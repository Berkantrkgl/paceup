import { SymbolView } from "expo-symbols";
import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { useTranslation } from "react-i18next";

import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { PacerAvatar } from "@/components/ui/PacerAvatar";
import {
  WORKOUT_SYMBOL,
  WorkoutTypeTag,
} from "@/components/ui/WorkoutTypeMark";
import { intlLocale } from "@/i18n";
import { formatPace, type Workout, type WorkoutStatus } from "@/lib/workouts";
import { useTheme } from "@/theme/ThemeContext";
import { opacity, withAlpha, type Theme } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/useThemedStyles";

export type PacerReply = { label: string; onPress: () => void };

type Props = {
  workout: Workout | null;
  status: WorkoutStatus | "rest";
  dateLabel: string;
  isToday: boolean;
  pacerLine: string;
  /** Pacer'ın cümlesine verilebilecek hazır yanıtlar; sohbeti o mesajla açar. */
  replies: PacerReply[];
  onComplete: () => void;
  onOpen: () => void;
};

/**
 * Seçili günün kartı: tip, başlık, üç rakam, Pacer'ın cümlesi ve yanıtları,
 * (bugünse) Tamamla.
 */
export function DayCard({
  workout,
  status,
  dateLabel,
  isToday,
  pacerLine,
  replies,
  onComplete,
  onOpen,
}: Props) {
  const { t } = useTranslation();
  const { colors, theme } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const num = new Intl.NumberFormat(intlLocale(), { maximumFractionDigits: 1 });

  const type = workout?.workout_type ?? "rest";
  const tint = colors.workout[type];
  const result = workout?.result ?? null;
  const done = status === "completed";

  const km =
    done && result ? result.actual_distance : workout?.planned_distance;
  const mins =
    done && result ? result.actual_duration : workout?.planned_duration;
  const pace = formatPace(
    done && result ? result.actual_pace_seconds : workout?.target_pace_seconds,
  );

  const badge =
    status === "completed" ? (
      <StatusBadge
        symbol="checkmark.circle.fill"
        color={colors.success}
        label={t("status.completed")}
      />
    ) : status === "missed" || status === "skipped" ? (
      <StatusBadge
        symbol="xmark.circle.fill"
        color={colors.danger}
        label={t(`status.${status}`)}
      />
    ) : (
      <AppText
        variant="footnote"
        color={isToday ? colors.text.primary : colors.text.secondary}
        style={styles.when}
      >
        {isToday ? t("home.today") : dateLabel}
      </AppText>
    );

  return (
    <Animated.View entering={FadeIn.duration(theme.motion.duration.base)}>
      {/* Zemin nötr: günün tipi etikette ve başlığın yanındaki simge diskinde söylenir */}
      <View style={styles.card}>
        {/* Detaya açılan alan yalnızca üst kısım: yanıtlar ve buton VoiceOver'da ayrı kalsın */}
        <Pressable
          onPress={workout ? onOpen : undefined}
          disabled={!workout}
          accessibilityRole={workout ? "button" : undefined}
          accessibilityHint={workout ? t("home.openWorkoutA11y") : undefined}
          style={styles.top}
        >
          <View style={styles.head}>
            <WorkoutTypeTag type={type} />
            {badge}
          </View>

          <View style={styles.titleRow}>
            <View
              style={[
                styles.typeDisc,
                { backgroundColor: withAlpha(tint, opacity.tag) },
              ]}
              importantForAccessibility="no-hide-descendants"
              accessibilityElementsHidden
            >
              <SymbolView
                name={WORKOUT_SYMBOL[type]}
                size={22}
                tintColor={tint}
                weight="semibold"
              />
            </View>
            <AppText variant="title2" style={styles.title}>
              {workout ? workout.title : t("home.restTitle")}
            </AppText>
          </View>

          {workout ? (
            <View style={styles.nums}>
              <Stat
                value={km != null ? num.format(km) : "–"}
                unit={t("common.km")}
                label={t("home.distance")}
              />
              <Stat
                value={mins != null ? String(mins) : "–"}
                unit={t("common.min")}
                label={t("home.duration")}
              />
              {pace ? <Stat value={pace} label={t("home.pace")} /> : null}
            </View>
          ) : null}

          {done && result ? (
            <AppText variant="subhead" color={colors.text.secondary}>
              {t("home.felt", { feeling: t(`feeling.${result.feeling}`) })}
              {result.user_notes ? ` · ${result.user_notes}` : ""}
            </AppText>
          ) : null}
        </Pressable>

        <View style={styles.pacer}>
          <View style={styles.pacerLine}>
            <PacerAvatar />
            <AppText variant="subhead" style={styles.pacerText}>
              {pacerLine}
            </AppText>
          </View>

          {replies.length ? (
            <View style={styles.replies}>
              {replies.map((r) => (
                <Chip key={r.label} label={r.label} onPress={r.onPress} />
              ))}
            </View>
          ) : null}
        </View>

        {isToday && workout && status === "scheduled" ? (
          <Button
            label={t("home.complete")}
            icon="checkmark"
            onPress={onComplete}
          />
        ) : null}
      </View>
    </Animated.View>
  );
}

function Stat({
  value,
  unit,
  label,
}: {
  value: string;
  unit?: string;
  label: string;
}) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  return (
    <View accessible accessibilityLabel={`${label}: ${value} ${unit ?? ""}`}>
      <AppText
        variant="title2"
        style={styles.statValue}
        maxFontSizeMultiplier={1.6}
      >
        {value}
        {unit ? (
          <AppText
            variant="subhead"
            color={colors.text.secondary}
            style={styles.statUnit}
          >
            {` ${unit}`}
          </AppText>
        ) : null}
      </AppText>
      <AppText variant="footnote" color={colors.text.secondary}>
        {label}
      </AppText>
    </View>
  );
}

function StatusBadge({
  symbol,
  color,
  label,
}: {
  symbol: "checkmark.circle.fill" | "xmark.circle.fill";
  color: string;
  label: string;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.badge}>
      <SymbolView name={symbol} size={14} tintColor={color} />
      <AppText variant="footnote" color={color} style={styles.when}>
        {label}
      </AppText>
    </View>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    card: {
      backgroundColor: t.colors.surface,
      borderRadius: t.radius.xl,
      padding: t.space.lg,
      gap: t.space.lg,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: t.colors.borderStrong,
      overflow: "hidden",
    },
    top: { gap: t.space.sm },
    head: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: t.space.sm,
      marginBottom: t.space.xs,
    },
    when: { fontWeight: "600" },
    titleRow: { flexDirection: "row", alignItems: "center", gap: t.space.md },
    typeDisc: {
      width: t.layout.typeDisc,
      height: t.layout.typeDisc,
      borderRadius: t.radius.pill,
      alignItems: "center",
      justifyContent: "center",
    },
    title: { flex: 1 },
    nums: {
      flexDirection: "row",
      flexWrap: "wrap",
      columnGap: t.space.xl,
      rowGap: t.space.sm,
      marginTop: t.space.xs,
    },
    statValue: { fontWeight: "800", fontVariant: ["tabular-nums"] },
    statUnit: { fontWeight: "600" },
    pacer: {
      gap: t.space.md,
      paddingTop: t.space.lg,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: t.colors.borderStrong,
    },
    pacerLine: { flexDirection: "row", gap: t.space.md },
    pacerText: { flex: 1 },
    // Yanıtlar kartın diğer öğeleri gibi sol kenardan başlar; sığmayan alt satıra iner
    replies: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm },
    badge: { flexDirection: "row", alignItems: "center", gap: t.space.xs },
  });
