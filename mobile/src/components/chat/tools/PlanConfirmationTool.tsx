// Pacer'ın "planı kurayım mı?" sorusu: evet, değişiklik iste ya da şimdilik kurma.

import React, { useMemo, useState } from "react";
import Markdown from "react-native-markdown-display";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";

import {
  QuestionCard,
  StepFade,
} from "@/components/chat/questions/QuestionKit";
import { markdownStyles } from "@/components/chat/ChatRows";
import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { useTheme } from "@/theme/ThemeContext";
import type { Theme } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/useThemedStyles";

interface Props {
  onSubmit: (
    data: { confirmed: boolean; feedback?: string },
    summary: string,
  ) => void;
  /** Pacer'ın kuracağı planın ya da yapacağı değişikliğin özeti */
  message?: string;
  /** "plan": yeni plan kurma; "change": aktif planda değişiklik */
  variant?: "plan" | "change";
}

export const PlanConfirmationTool = ({
  onSubmit,
  message,
  variant = "plan",
}: Props) => {
  const { t } = useTranslation();
  const change = variant === "change";
  const k = {
    title: change ? "questions.changeTitle" : "questions.confirmTitle",
    yes: change ? "questions.changeYes" : "questions.confirmYes",
    other: change ? "questions.changeOther" : "questions.confirmChange",
    no: change ? "questions.changeNo" : "questions.confirmNo",
    yesSummary: change
      ? "questions.changeYesSummary"
      : "questions.confirmYesSummary",
    noSummary: change
      ? "questions.changeNoSummary"
      : "questions.confirmNoSummary",
  } as const;
  const { colors, isDark, theme } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const md = useMemo(() => markdownStyles(theme), [theme]);
  const [changing, setChanging] = useState(false);
  const [feedback, setFeedback] = useState("");

  const sendChange = () => {
    const text = feedback.trim();
    if (!text) return;
    onSubmit({ confirmed: false, feedback: text }, text);
  };

  if (changing) {
    return (
      <QuestionCard
        title={t(k.other)}
        footer={
          <>
            <Button
              kind="secondary"
              label={t("questions.back")}
              onPress={() => setChanging(false)}
              style={styles.back}
            />
            <Button
              label={t("questions.send")}
              icon="arrow.up"
              onPress={sendChange}
              disabled={!feedback.trim()}
              style={styles.grow}
            />
          </>
        }
      >
        <StepFade id="change">
          <TextInput
            value={feedback}
            onChangeText={setFeedback}
            placeholder={t("questions.changePlaceholder")}
            placeholderTextColor={colors.text.secondary}
            selectionColor={colors.accent}
            keyboardAppearance={isDark ? "dark" : "light"}
            multiline
            autoFocus
            style={styles.input}
            accessibilityLabel={t(k.other)}
          />
        </StepFade>
      </QuestionCard>
    );
  }

  return (
    <QuestionCard title={t(k.title)}>
      {/* Pacer bu mesajı Markdown'la yazıyor (kalın, liste): satırlarıyla aynı çizilir */}
      {message ? <Markdown style={md}>{message}</Markdown> : null}
      <View style={styles.actions}>
        <Button
          label={t(k.yes)}
          icon="checkmark"
          onPress={() => onSubmit({ confirmed: true }, t(k.yesSummary))}
        />
        <Button
          kind="secondary"
          label={t(k.other)}
          onPress={() => setChanging(true)}
        />
        {/* Reddetmek ekranın amacı değil: dolu düğme olmaz, sessiz bir metin satırı */}
        <Pressable
          onPress={() => onSubmit({ confirmed: false }, t(k.noSummary))}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.quiet,
            pressed && styles.quietPressed,
          ]}
        >
          <AppText
            variant="subhead"
            color={colors.text.secondary}
            style={styles.quietText}
          >
            {t(k.no)}
          </AppText>
        </Pressable>
      </View>
    </QuestionCard>
  );
};

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    grow: { flex: 1 },
    back: { flex: 0, paddingHorizontal: t.space.xl },
    actions: { gap: t.space.sm },
    quiet: {
      minHeight: t.layout.minTouch,
      alignItems: "center",
      justifyContent: "center",
    },
    quietPressed: { opacity: 0.6 },
    quietText: { fontWeight: "600" },
    input: {
      ...t.type.body,
      color: t.colors.text.primary,
      backgroundColor: t.colors.surfaceVariant,
      borderRadius: t.radius.md,
      paddingHorizontal: t.space.lg,
      paddingTop: t.space.md,
      paddingBottom: t.space.md,
      minHeight: t.layout.minTouch * 2,
      textAlignVertical: "top",
    },
  });
