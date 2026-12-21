// Pacer'ın "hangi günler koşabilirsin?" sorusu ve uzun koşu günü.

import React, { useContext, useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";

import { QuestionCard } from "@/components/chat/questions/QuestionKit";
import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { intlLocale } from "@/i18n";
import { useTheme } from "@/theme/ThemeContext";
import type { Theme } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/useThemedStyles";
import { AuthContext } from "@/utils/authContext";

// Sunucuya giden id'ler eskisiyle aynı; index 0 = pazartesi (preferred_running_days)
const DAY_IDS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
type DayId = (typeof DAY_IDS)[number];

/** Pazartesiden başlayan, yerel dilde kısa ve uzun gün adları. */
function useDayNames() {
  return useMemo(() => {
    const monday = new Date(2024, 0, 1); // bir pazartesi
    const fmt = (style: "short" | "long") =>
      new Intl.DateTimeFormat(intlLocale(), { weekday: style });
    return DAY_IDS.map((_, i) => {
      const d = new Date(monday.getFullYear(), 0, 1 + i);
      return { short: fmt("short").format(d), long: fmt("long").format(d) };
    });
  }, []);
}

interface Props {
  onSubmit: (data: object, summary: string) => void;
}

export const AvailabilityTool = ({ onSubmit }: Props) => {
  const { t } = useTranslation();
  const { user } = useContext(AuthContext);
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const names = useDayNames();

  // Profilde kayıtlı günler varsa onlarla başlar
  const [days, setDays] = useState<DayId[]>(() => {
    const saved = (user as any)?.preferred_running_days;
    return Array.isArray(saved)
      ? (saved.map((i: number) => DAY_IDS[i]).filter(Boolean) as DayId[])
      : [];
  });
  const [longRun, setLongRun] = useState<DayId | null>(null);

  const ordered = DAY_IDS.filter((d) => days.includes(d));

  const toggle = (id: DayId) => {
    if (days.includes(id)) {
      setDays((prev) => prev.filter((d) => d !== id));
      if (longRun === id) setLongRun(null);
    } else {
      setDays((prev) => [...prev, id]);
    }
  };

  const submit = () => {
    const short = (id: DayId) => names[DAY_IDS.indexOf(id)].short;
    onSubmit(
      { days: ordered, long_run: longRun },
      t("questions.daysSummary", {
        days: ordered.map(short).join(", "),
        longRun: longRun ? short(longRun) : t("questions.longRunAuto"),
      }),
    );
  };

  return (
    <QuestionCard
      title={t("questions.daysTitle")}
      body={t("questions.daysBody")}
      footer={
        <Button
          label={t("questions.continue")}
          onPress={submit}
          disabled={ordered.length === 0}
          accessibilityHint={
            ordered.length === 0 ? t("questions.pickOneDay") : undefined
          }
          style={styles.grow}
        />
      }
    >
      <View style={styles.week}>
        {DAY_IDS.map((id, i) => {
          const on = days.includes(id);
          return (
            <Pressable
              key={id}
              onPress={() => toggle(id)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              accessibilityLabel={names[i].long}
              style={({ pressed }) => [
                styles.day,
                on && styles.dayOn,
                pressed && !on && styles.dayPressed,
              ]}
            >
              <AppText
                variant="footnote"
                color={on ? colors.background : colors.text.secondary}
                style={styles.dayText}
                maxFontSizeMultiplier={1.3}
              >
                {names[i].short}
              </AppText>
            </Pressable>
          );
        })}
      </View>

      {ordered.length > 0 ? (
        <View style={styles.longRun}>
          <AppText variant="headline">{t("questions.longRunTitle")}</AppText>
          <View style={styles.chips} accessibilityRole="radiogroup">
            <Chip
              label={t("questions.longRunCoach")}
              selected={longRun === null}
              onPress={() => setLongRun(null)}
            />
            {ordered.map((id) => (
              <Chip
                key={id}
                label={names[DAY_IDS.indexOf(id)].short}
                selected={longRun === id}
                onPress={() => setLongRun(id)}
              />
            ))}
          </View>
        </View>
      ) : (
        <AppText variant="footnote" color={colors.text.secondary}>
          {t("questions.pickOneDay")}
        </AppText>
      )}
    </QuestionCard>
  );
};

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    grow: { flex: 1 },
    week: { flexDirection: "row", gap: t.space.xs },
    day: {
      flex: 1,
      minHeight: t.layout.minTouch + t.space.sm,
      borderRadius: t.radius.md,
      backgroundColor: t.colors.surfaceVariant,
      alignItems: "center",
      justifyContent: "center",
    },
    dayOn: { backgroundColor: t.colors.text.primary },
    dayPressed: { backgroundColor: t.colors.borderStrong },
    dayText: { fontWeight: "700" },
    longRun: { gap: t.space.md },
    chips: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm },
  });
