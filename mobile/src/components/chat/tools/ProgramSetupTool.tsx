// Pacer'ın üç adımlı sorusu: hedef, başlangıç, süre.
// Tarihler yerel YYYY-MM-DD gider (toISOString Türkiye'de günü bir geri kaydırırdı).

import SegmentedControl from "@react-native-segmented-control/segmented-control";
import { SymbolView } from "expo-symbols";
import React, { useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";

import {
  ChoiceRow,
  DateRow,
  QuestionCard,
  RowGroup,
  StepFade,
} from "@/components/chat/questions/QuestionKit";
import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { intlLocale } from "@/i18n";
import { toDateKey } from "@/lib/workouts";
import { useTheme } from "@/theme/ThemeContext";
import type { Theme } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/useThemedStyles";

// id'ler ve Pacer'a giden "goal" metni eskisiyle aynı (sunucu bu adlarla konuşuyor)
const GOALS = [
  {
    id: "5k",
    label: "goal5k",
    detail: "goal5kDetail",
    serverLabel: "5 Kilometre",
  },
  {
    id: "10k",
    label: "goal10k",
    detail: "goal10kDetail",
    serverLabel: "10 Kilometre",
  },
  {
    id: "half_marathon",
    label: "goalHalf",
    detail: "goalHalfDetail",
    serverLabel: "Yarı Maraton",
  },
  {
    id: "marathon",
    label: "goalMarathon",
    detail: "goalMarathonDetail",
    serverLabel: "Maraton",
  },
  {
    id: "weight_loss",
    label: "goalFit",
    detail: "goalFitDetail",
    serverLabel: "Kilo Verme",
  },
  {
    id: "custom",
    label: "goalCustom",
    detail: null,
    serverLabel: "Özel Hedef",
  },
] as const;

type GoalId = (typeof GOALS)[number]["id"];
type Duration = "weeks" | "date" | "auto";

const MAX_WEEKS = 24;
const MIN_WEEKS = 4;
const MAX_START_DAYS = 14;
const DEFAULT_RACE_WEEKS = 12;
const STEPS = 3;

function addDays(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

function startOfToday(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

function nextMonday(): Date {
  const today = startOfToday();
  const day = today.getDay(); // 0 = pazar
  return addDays(today, day === 0 ? 1 : 8 - day);
}

const sameDay = (a: Date, b: Date) => toDateKey(a) === toDateKey(b);

interface Props {
  onSubmit: (data: object, summary: string) => void;
}

export const ProgramSetupTool = ({ onSubmit }: Props) => {
  const { t } = useTranslation();
  const { colors, isDark } = useTheme();
  const styles = useThemedStyles(makeStyles);

  const [step, setStep] = useState(1);
  const [goal, setGoal] = useState<GoalId | null>(null);
  const [customGoal, setCustomGoal] = useState("");
  const [start, setStart] = useState(() => addDays(startOfToday(), 1));
  const [duration, setDuration] = useState<Duration>("weeks");
  const [weeks, setWeeks] = useState(8);
  const [race, setRace] = useState(() =>
    addDays(startOfToday(), DEFAULT_RACE_WEEKS * 7),
  );

  const shortDate = (d: Date) =>
    new Intl.DateTimeFormat(intlLocale(), {
      day: "numeric",
      month: "long",
    }).format(d);

  const goalText = () => {
    if (goal === "custom") return customGoal.trim();
    const g = GOALS.find((x) => x.id === goal);
    return g ? t(`questions.${g.label}`) : "";
  };

  const canContinue =
    step !== 1 ||
    (!!goal && (goal !== "custom" || customGoal.trim().length > 2));

  const changeStart = (d: Date) => {
    setStart(d);
    // Yarış başlangıçtan en az MIN_WEEKS sonra kalsın
    if (race < addDays(d, MIN_WEEKS * 7))
      setRace(addDays(d, DEFAULT_RACE_WEEKS * 7));
  };

  const submit = () => {
    const g = GOALS.find((x) => x.id === goal)!;
    const serverGoal = goal === "custom" ? customGoal.trim() : g.serverLabel;
    const mode =
      duration === "weeks"
        ? "duration"
        : duration === "date"
          ? "race_date"
          : "ai_decide";
    const value =
      duration === "weeks"
        ? String(weeks)
        : duration === "date"
          ? toDateKey(race)
          : "auto";
    const durationText =
      duration === "weeks"
        ? t("questions.weeksValue", { count: weeks })
        : duration === "date"
          ? t("questions.untilDate", { date: shortDate(race) })
          : t("questions.coachPicks");
    onSubmit(
      { goal: serverGoal, mode, value, start_date: toDateKey(start) },
      t("questions.setupSummary", {
        goal: goalText(),
        start: shortDate(start),
        duration: durationText,
      }),
    );
  };

  const titles = [
    t("questions.goalTitle"),
    t("questions.startTitle"),
    t("questions.durationTitle"),
  ];

  const quickStarts = [
    { label: t("questions.today"), date: startOfToday() },
    { label: t("questions.tomorrow"), date: addDays(startOfToday(), 1) },
    { label: t("questions.nextMonday"), date: nextMonday() },
  ];

  return (
    <QuestionCard
      title={titles[step - 1]}
      step={t("questions.step", { step, total: STEPS })}
      footer={
        <>
          {step > 1 ? (
            <Button
              kind="secondary"
              label={t("questions.back")}
              onPress={() => setStep(step - 1)}
              style={styles.back}
            />
          ) : null}
          <Button
            label={step < STEPS ? t("questions.continue") : t("questions.done")}
            icon={step < STEPS ? undefined : "checkmark"}
            onPress={() => (step < STEPS ? setStep(step + 1) : submit())}
            disabled={!canContinue}
            style={styles.grow}
          />
        </>
      }
    >
      {step === 1 ? (
        <StepFade id="goal">
          <RowGroup>
            {GOALS.map((g) => (
              <ChoiceRow
                key={g.id}
                label={t(`questions.${g.label}`)}
                detail={g.detail ? t(`questions.${g.detail}`) : undefined}
                selected={goal === g.id}
                onPress={() => setGoal(g.id)}
              />
            ))}
          </RowGroup>
          {goal === "custom" ? (
            <TextInput
              value={customGoal}
              onChangeText={setCustomGoal}
              placeholder={t("questions.goalCustomPlaceholder")}
              placeholderTextColor={colors.text.secondary}
              selectionColor={colors.accent}
              keyboardAppearance={isDark ? "dark" : "light"}
              autoFocus
              autoCapitalize="sentences"
              returnKeyType="done"
              style={styles.input}
              accessibilityLabel={t("questions.goalCustom")}
            />
          ) : null}
        </StepFade>
      ) : null}

      {step === 2 ? (
        <StepFade id="start">
          <View style={styles.chips} accessibilityRole="radiogroup">
            {quickStarts.map((q) => (
              <Chip
                key={q.label}
                label={q.label}
                selected={sameDay(start, q.date)}
                onPress={() => changeStart(q.date)}
              />
            ))}
          </View>
          <RowGroup>
            <DateRow
              label={t("questions.startDate")}
              value={start}
              onChange={changeStart}
              minimumDate={startOfToday()}
              maximumDate={addDays(startOfToday(), MAX_START_DAYS)}
            />
          </RowGroup>
        </StepFade>
      ) : null}

      {step === 3 ? (
        <StepFade id="duration">
          <SegmentedControl
            values={[
              t("questions.byWeeks"),
              t("questions.byDate"),
              t("questions.byCoach"),
            ]}
            selectedIndex={["weeks", "date", "auto"].indexOf(duration)}
            onChange={(e) =>
              setDuration(
                (["weeks", "date", "auto"] as Duration[])[
                  e.nativeEvent.selectedSegmentIndex
                ],
              )
            }
            appearance={isDark ? "dark" : "light"}
          />

          {duration === "weeks" ? (
            <View style={styles.stepper}>
              <RoundButton
                symbol="minus"
                label={t("questions.fewerWeeks")}
                disabled={weeks <= MIN_WEEKS}
                onPress={() => setWeeks((w) => Math.max(MIN_WEEKS, w - 1))}
              />
              <View
                style={styles.weeks}
                accessible
                accessibilityRole="adjustable"
                accessibilityLabel={t("questions.byWeeks")}
                accessibilityValue={{
                  text: t("questions.weeksValue", { count: weeks }),
                }}
                accessibilityActions={[
                  { name: "increment" },
                  { name: "decrement" },
                ]}
                onAccessibilityAction={(e) =>
                  setWeeks((w) =>
                    e.nativeEvent.actionName === "increment"
                      ? Math.min(MAX_WEEKS, w + 1)
                      : Math.max(MIN_WEEKS, w - 1),
                  )
                }
              >
                <AppText variant="display">{weeks}</AppText>
                <AppText variant="subhead" color={colors.text.secondary}>
                  {t("plans.weeksUnit")}
                </AppText>
              </View>
              <RoundButton
                symbol="plus"
                label={t("questions.moreWeeks")}
                disabled={weeks >= MAX_WEEKS}
                onPress={() => setWeeks((w) => Math.min(MAX_WEEKS, w + 1))}
              />
            </View>
          ) : null}

          {duration === "date" ? (
            <RowGroup>
              <DateRow
                label={t("questions.raceDate")}
                value={race}
                onChange={setRace}
                minimumDate={addDays(start, MIN_WEEKS * 7)}
                maximumDate={addDays(start, MAX_WEEKS * 7)}
              />
            </RowGroup>
          ) : null}

          {duration === "auto" ? (
            <AppText variant="body">{t("questions.coachDecides")}</AppText>
          ) : (
            <AppText variant="footnote" color={colors.text.secondary}>
              {t("questions.shortPlanNote")}
            </AppText>
          )}
        </StepFade>
      ) : null}
    </QuestionCard>
  );
};

function RoundButton({
  symbol,
  label,
  disabled,
  onPress,
}: {
  symbol: "minus" | "plus";
  label: string;
  disabled: boolean;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        styles.round,
        pressed && styles.roundPressed,
        disabled && styles.roundOff,
      ]}
    >
      <SymbolView
        name={symbol}
        size={20}
        weight="semibold"
        tintColor={colors.text.primary}
      />
    </Pressable>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    grow: { flex: 1 },
    back: { flex: 0, paddingHorizontal: t.space.xl },
    chips: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm },
    input: {
      ...t.type.body,
      color: t.colors.text.primary,
      backgroundColor: t.colors.surfaceVariant,
      borderRadius: t.radius.md,
      paddingHorizontal: t.space.lg,
      paddingVertical: t.space.md,
      minHeight: t.layout.minTouch + t.space.xs,
    },
    stepper: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingVertical: t.space.sm,
    },
    weeks: { alignItems: "center", gap: t.space.xxs },
    round: {
      width: t.layout.minTouch + t.space.xs,
      height: t.layout.minTouch + t.space.xs,
      borderRadius: t.radius.pill,
      backgroundColor: t.colors.surfaceVariant,
      alignItems: "center",
      justifyContent: "center",
    },
    roundPressed: { backgroundColor: t.colors.borderStrong },
    roundOff: { opacity: 0.45 },
  });
