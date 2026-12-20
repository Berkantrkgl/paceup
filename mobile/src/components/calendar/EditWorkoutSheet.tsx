import { SymbolView } from "expo-symbols";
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
import { WORKOUT_SYMBOL } from "@/components/ui/WorkoutTypeMark";
import { intlLocale } from "@/i18n";
import type { Workout } from "@/lib/workouts";
import { useTheme } from "@/theme/ThemeContext";
import {
  opacity,
  withAlpha,
  type Theme,
  type WorkoutType,
} from "@/theme/tokens";
import { useThemedStyles } from "@/theme/useThemedStyles";

export type EditPayload = {
  title: string;
  workout_type: WorkoutType;
  planned_distance: number;
  planned_duration: number;
  description: string;
};

type Props = {
  workout: Workout;
  visible: boolean;
  onClose: () => void;
  /** Hata durumunda reddedilir; sayfa açık kalır ve mesaj gösterir. */
  onSave: (p: EditPayload) => Promise<void>;
};

const RUN_TYPES: WorkoutType[] = ["easy", "tempo", "interval", "long"];

/** Planlanan antrenmanı düzenleme (PATCH /workouts/:id/). */
export function EditWorkoutSheet({ workout, visible, onClose, onSave }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const num = new Intl.NumberFormat(intlLocale(), { maximumFractionDigits: 1 });

  const [title, setTitle] = useState("");
  const [type, setType] = useState<WorkoutType>("easy");
  const [distance, setDistance] = useState("");
  const [duration, setDuration] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setTitle(workout.title);
    setType(workout.workout_type === "rest" ? "easy" : workout.workout_type);
    setDistance(num.format(workout.planned_distance || 0));
    setDuration(String(workout.planned_duration || ""));
    setNote(workout.description || "");
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, workout.id]);

  const save = async () => {
    const d = parseFloat(distance.replace(",", "."));
    const m = parseInt(duration, 10);
    if (!title.trim() || !(d > 0) || !(m > 0)) {
      setError(t("edit.invalid"));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave({
        title: title.trim(),
        workout_type: type,
        planned_distance: d,
        planned_duration: m,
        description: note.trim(),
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

        <ScrollView
          contentContainerStyle={styles.body}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          automaticallyAdjustKeyboardInsets
          showsVerticalScrollIndicator={false}
        >
          <AppText variant="largeTitle" accessibilityRole="header">
            {t("edit.title")}
          </AppText>

          <Field label={t("edit.name")}>
            <TextInput
              value={title}
              onChangeText={setTitle}
              style={[styles.input, styles.text]}
              accessibilityLabel={t("edit.name")}
              returnKeyType="done"
            />
          </Field>

          <Field label={t("edit.type")}>
            <View style={styles.types} accessibilityRole="radiogroup">
              {RUN_TYPES.map((k) => {
                const on = k === type;
                const c = colors.workout[k];
                return (
                  <Pressable
                    key={k}
                    onPress={() => setType(k)}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                    style={[
                      styles.type,
                      {
                        backgroundColor: on ? c : withAlpha(c, opacity.tag),
                        borderColor: c,
                      },
                    ]}
                  >
                    <SymbolView
                      name={WORKOUT_SYMBOL[k]}
                      size={14}
                      tintColor={on ? colors.background : c}
                      weight="bold"
                    />
                    <AppText
                      variant="subhead"
                      color={on ? colors.background : c}
                      style={styles.typeText}
                    >
                      {t(`workoutType.${k}`)}
                    </AppText>
                  </Pressable>
                );
              })}
            </View>
          </Field>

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

          <Field label={t("edit.note")}>
            <TextInput
              value={note}
              onChangeText={setNote}
              placeholder={t("edit.notePlaceholder")}
              placeholderTextColor={colors.text.secondary}
              multiline
              style={[styles.input, styles.note]}
              accessibilityLabel={t("edit.note")}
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
            label={t("edit.save")}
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
    text: { ...t.type.body },
    note: { ...t.type.body, minHeight: 88, textAlignVertical: "top" },
    types: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm },
    type: {
      flexDirection: "row",
      alignItems: "center",
      gap: t.space.xs,
      paddingHorizontal: t.space.md,
      minHeight: t.layout.minTouch - t.space.xs,
      borderRadius: t.radius.pill,
      borderWidth: 1.5,
    },
    typeText: { fontWeight: "600" },
  });
