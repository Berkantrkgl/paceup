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
  /** Pacer'ın kuracağı planın özeti */
  message?: string;
}

export const PlanConfirmationTool = ({ onSubmit, message }: Props) => {
  const { t } = useTranslation();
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
        title={t("questions.confirmChange")}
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
            accessibilityLabel={t("questions.confirmChange")}
          />
        </StepFade>
      </QuestionCard>
    );
  }

  return (
    <QuestionCard title={t("questions.confirmTitle")}>
      {/* Pacer bu mesajı Markdown'la yazıyor (kalın, liste): satırlarıyla aynı çizilir */}
      {message ? <Markdown style={md}>{message}</Markdown> : null}
      <View style={styles.actions}>
        <Button
          label={t("questions.confirmYes")}
          icon="checkmark"
          onPress={() =>
            onSubmit({ confirmed: true }, t("questions.confirmYesSummary"))
          }
        />
        <Button
          kind="secondary"
          label={t("questions.confirmChange")}
          onPress={() => setChanging(true)}
        />
        {/* Reddetmek ekranın amacı değil: dolu düğme olmaz, sessiz bir metin satırı */}
        <Pressable
          onPress={() =>
            onSubmit({ confirmed: false }, t("questions.confirmNoSummary"))
          }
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
            {t("questions.confirmNo")}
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
