import SegmentedControl from "@react-native-segmented-control/segmented-control";
import React, { useEffect, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { useTranslation } from "react-i18next";

import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { intlLocale } from "@/i18n";
import type { Feeling, Workout } from "@/lib/workouts";
import { useTheme } from "@/theme/ThemeContext";
import type { Theme } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/useThemedStyles";

export type CompletePayload = {
  distanceKm: number;
  durationMin: number;
  feeling: Feeling;
  note: string;
};

type Props = {
  workout: Workout | null;
  visible: boolean;
  onClose: () => void;
  /** Hata durumunda reddedilir; sayfa açık kalır ve mesaj gösterir. */
  onSubmit: (p: CompletePayload) => Promise<void>;
};

const FEELINGS: Feeling[] = ["easy", "normal", "hard"];

/** "Nasıldı?" — tamamlanan antrenmanın gerçek değerleri. Planlanan değerler dolu gelir. */
export function CompleteSheet({ workout, visible, onClose, onSubmit }: Props) {
  const { t } = useTranslation();
  const { colors, isDark } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const num = new Intl.NumberFormat(intlLocale(), { maximumFractionDigits: 1 });

  const [distance, setDistance] = useState("");
  const [duration, setDuration] = useState("");
  const [feeling, setFeeling] = useState<Feeling>("normal");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (visible && workout) {
      setDistance(num.format(workout.planned_distance));
      setDuration(String(workout.planned_duration || ""));
      setFeeling("normal");
      setNote("");
      setError(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, workout?.id]);

  if (!workout) return null;

  const save = async () => {
    const d = parseFloat(distance.replace(",", "."));
    const m = parseInt(duration, 10);
    if (!(d > 0) || !(m > 0)) {
      setError(t("complete.invalid"));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSubmit({
        distanceKm: d,
        durationMin: m,
        feeling,
        note: note.trim(),
      });
    } catch {
      setError(t("complete.error"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <View style={styles.sheet}>
        <View style={styles.bar}>
          <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button">
            <AppText variant="body" color={colors.accent}>
              {t("common.cancel")}
            </AppText>
          </Pressable>
        </View>

        {/* Klavye açıldığında içerik kayar, Kaydet klavyenin altında kalmaz; aşağı sürükleyince klavye kapanır */}
        <ScrollView
          contentContainerStyle={styles.body}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          automaticallyAdjustKeyboardInsets
          showsVerticalScrollIndicator={false}
        >
          <AppText variant="largeTitle">{t("complete.title")}</AppText>
          <AppText variant="subhead" color={colors.text.secondary}>
            {t("complete.subtitle", {
              title: workout.title,
              km: num.format(workout.planned_distance),
            })}
          </AppText>

          <View style={styles.row}>
            <Field label={t("complete.distance")}>
              <TextInput
                value={distance}
                onChangeText={setDistance}
                keyboardType="decimal-pad"
                style={styles.input}
                accessibilityLabel={t("complete.distance")}
                selectTextOnFocus
              />
            </Field>
            <Field label={t("complete.duration")}>
              <TextInput
                value={duration}
                onChangeText={setDuration}
                keyboardType="number-pad"
                style={styles.input}
                accessibilityLabel={t("complete.duration")}
                selectTextOnFocus
              />
            </Field>
          </View>

          <Field label={t("complete.feeling")}>
            {/* iOS'un kendi segmented control'ü: VoiceOver ve karanlık mod hazır gelir */}
            <SegmentedControl
              values={FEELINGS.map((f) => t(`feeling.${f}`))}
              selectedIndex={FEELINGS.indexOf(feeling)}
              onChange={(e) =>
                setFeeling(FEELINGS[e.nativeEvent.selectedSegmentIndex])
              }
              appearance={isDark ? "dark" : "light"}
              style={styles.segment}
            />
          </Field>

          <Field label={t("complete.note")}>
            <TextInput
              value={note}
              onChangeText={setNote}
              placeholder={t("complete.notePlaceholder")}
              placeholderTextColor={colors.text.secondary}
              multiline
              style={[styles.input, styles.note]}
              accessibilityLabel={t("complete.note")}
            />
          </Field>

          {error ? (
            <AppText
              variant="subhead"
              color={colors.danger}
              accessibilityLiveRegion="polite"
            >
              {error}
            </AppText>
          ) : null}

          <Button
            label={t("complete.save")}
            icon="checkmark"
            onPress={save}
            loading={saving}
          />
        </ScrollView>
      </View>
    </Modal>
  );
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  return (
    <View style={styles.field}>
      <AppText
        variant="footnote"
        color={colors.text.secondary}
        style={styles.fieldLabel}
      >
        {label}
      </AppText>
      {children}
    </View>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    sheet: { flex: 1, backgroundColor: t.colors.background },
    bar: {
      paddingHorizontal: t.layout.screenPadding,
      paddingTop: t.space.lg,
      alignItems: "flex-start",
    },
    body: {
      padding: t.layout.screenPadding,
      gap: t.space.lg,
      paddingBottom: t.space.xxxl,
    },
    row: { flexDirection: "row", gap: t.space.md },
    field: { flex: 1, gap: t.space.sm },
    fieldLabel: { fontWeight: "600" },
    input: {
      ...t.type.title3,
      color: t.colors.text.primary,
      backgroundColor: t.colors.surface,
      borderRadius: t.radius.md,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: t.colors.borderStrong,
      paddingHorizontal: t.space.md,
      paddingVertical: t.space.md,
      minHeight: t.layout.minTouch,
    },
    note: { ...t.type.body, minHeight: 88, textAlignVertical: "top" },
    segment: { minHeight: 36 },
  });
