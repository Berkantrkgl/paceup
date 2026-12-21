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
import { PaceSpinner } from "@/components/ui/PaceSpinner";
import { WORKOUT_SYMBOL } from "@/components/ui/WorkoutTypeMark";
import { intlLocale } from "@/i18n";
import { formatPace, type Workout } from "@/lib/workouts";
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

  // Tempo, mesafe ve süreden canlı hesaplanır (yalnızca bilgi; sunucu kendi hesaplar)
  const dNum = parseFloat(distance.replace(",", "."));
  const mNum = parseInt(duration, 10);
  const pace = dNum > 0 && mNum > 0 ? formatPace((mNum * 60) / dNum) : null;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <View style={styles.sheet}>
        {/* iOS formu: Vazgeç | başlık | Kaydet */}
        <View style={styles.bar}>
          <Pressable
            onPress={onClose}
            hitSlop={12}
            accessibilityRole="button"
            style={styles.barSide}
          >
            <AppText variant="body">{t("common.cancel")}</AppText>
          </Pressable>
          <AppText
            variant="headline"
            accessibilityRole="header"
            numberOfLines={1}
            style={styles.barTitle}
          >
            {t("edit.title")}
          </AppText>
          <View style={[styles.barSide, styles.barEnd]}>
            {saving ? (
              <PaceSpinner size="small" color={colors.text.secondary} />
            ) : (
              <Pressable onPress={save} hitSlop={12} accessibilityRole="button">
                <AppText variant="body" style={styles.bold}>
                  {t("edit.save")}
                </AppText>
              </Pressable>
            )}
          </View>
        </View>

        <ScrollView
          contentContainerStyle={styles.body}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          automaticallyAdjustKeyboardInsets
          showsVerticalScrollIndicator={false}
        >
          <Section label={t("edit.name")}>
            <View style={styles.group}>
              <TextInput
                value={title}
                onChangeText={setTitle}
                style={[styles.row, styles.input]}
                accessibilityLabel={t("edit.name")}
                returnKeyType="done"
              />
            </View>
          </Section>

          <Section label={t("edit.type")}>
            {/* Takvimin gün kutularıyla aynı dil: tipin renginde yıkanmış kutu, seçili olan koyu ve mürekkep çerçeveli */}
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
                        backgroundColor: withAlpha(
                          c,
                          on ? opacity.done : opacity.tint,
                        ),
                        borderColor: on
                          ? colors.text.primary
                          : withAlpha(c, opacity.muted),
                        borderWidth: on ? 2 : 1,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.typeDisc,
                        { backgroundColor: withAlpha(c, opacity.tag) },
                      ]}
                    >
                      <SymbolView
                        name={WORKOUT_SYMBOL[k]}
                        size={14}
                        tintColor={on ? colors.text.primary : c}
                        weight="bold"
                      />
                    </View>
                    <AppText
                      variant="subhead"
                      style={styles.typeText}
                      numberOfLines={1}
                    >
                      {t(`workoutType.${k}`)}
                    </AppText>
                  </Pressable>
                );
              })}
            </View>
          </Section>

          <Section label={t("edit.target")}>
            <View style={styles.group}>
              <ValueRow label={t("home.distance")} unit={t("common.km")}>
                <TextInput
                  value={distance}
                  onChangeText={setDistance}
                  keyboardType="decimal-pad"
                  style={styles.value}
                  accessibilityLabel={t("complete.distance")}
                  selectTextOnFocus
                />
              </ValueRow>
              <ValueRow
                label={t("home.duration")}
                unit={t("common.min")}
                divider
              >
                <TextInput
                  value={duration}
                  onChangeText={setDuration}
                  keyboardType="number-pad"
                  style={styles.value}
                  accessibilityLabel={t("complete.duration")}
                  selectTextOnFocus
                />
              </ValueRow>
              <ValueRow label={t("edit.pace")} unit="/km" divider>
                <AppText
                  variant="body"
                  color={colors.text.secondary}
                  style={styles.paceValue}
                >
                  {pace ?? "–"}
                </AppText>
              </ValueRow>
            </View>
          </Section>

          <Section label={t("edit.note")}>
            <View style={styles.group}>
              <TextInput
                value={note}
                onChangeText={setNote}
                placeholder={t("edit.notePlaceholder")}
                placeholderTextColor={colors.text.secondary}
                multiline
                style={[styles.row, styles.input, styles.note]}
                accessibilityLabel={t("edit.note")}
              />
            </View>
          </Section>

          {error ? (
            <AppText
              variant="subhead"
              color={colors.danger}
              accessibilityLiveRegion="polite"
            >
              {error}
            </AppText>
          ) : (
            <AppText
              variant="footnote"
              color={colors.text.secondary}
              style={styles.hint}
            >
              {t("edit.paceHint")}
            </AppText>
          )}
        </ScrollView>
      </View>
    </Modal>
  );
}

function Section({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  return (
    <View style={styles.section}>
      <AppText
        variant="footnote"
        color={colors.text.secondary}
        style={styles.sectionLabel}
      >
        {label}
      </AppText>
      {children}
    </View>
  );
}

/** Gruplu satır: solda ad, sağda değer ve birimi. */
function ValueRow({
  label,
  unit,
  divider = false,
  children,
}: {
  label: string;
  unit: string;
  divider?: boolean;
  children: React.ReactNode;
}) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  return (
    <View style={[styles.row, styles.valueRow, divider && styles.divider]}>
      <AppText variant="body">{label}</AppText>
      <View style={styles.valueWrap}>
        {children}
        <AppText variant="body" color={colors.text.secondary}>
          {unit}
        </AppText>
      </View>
    </View>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    sheet: { flex: 1, backgroundColor: t.colors.background },
    bar: {
      flexDirection: "row",
      alignItems: "center",
      minHeight: t.layout.minTouch + t.space.sm,
      paddingHorizontal: t.layout.screenPadding,
      paddingTop: t.space.sm,
    },
    barSide: { flex: 1 },
    barEnd: { alignItems: "flex-end" },
    barTitle: { flex: 2, textAlign: "center" },
    bold: { fontWeight: "700" },
    body: {
      padding: t.layout.screenPadding,
      gap: t.space.lg,
      paddingBottom: t.space.xxxl,
    },
    section: { gap: t.space.sm },
    sectionLabel: { fontWeight: "600", paddingHorizontal: t.space.xs },
    group: {
      backgroundColor: t.colors.surface,
      borderRadius: t.radius.md,
      overflow: "hidden",
    },
    row: {
      minHeight: t.layout.minTouch + t.space.xs,
      paddingHorizontal: t.space.lg,
    },
    input: {
      ...t.type.body,
      color: t.colors.text.primary,
      paddingVertical: t.space.md,
    },
    note: {
      minHeight: t.layout.minTouch * 2,
      textAlignVertical: "top",
    },
    valueRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: t.space.md,
    },
    divider: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: t.colors.border,
    },
    valueWrap: { flexDirection: "row", alignItems: "center", gap: t.space.xs },
    value: {
      ...t.type.body,
      fontWeight: "600",
      fontVariant: ["tabular-nums"],
      color: t.colors.text.primary,
      textAlign: "right",
      minWidth: t.layout.minTouch,
      paddingVertical: t.space.md,
    },
    paceValue: { fontVariant: ["tabular-nums"] },
    hint: { textAlign: "center" },
    types: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm },
    type: {
      flexBasis: "48%",
      flexGrow: 1,
      flexDirection: "row",
      alignItems: "center",
      gap: t.space.sm + t.space.xxs,
      padding: t.space.md,
      borderRadius: t.radius.md + t.space.xxs,
    },
    typeDisc: {
      width: t.layout.roundControl - t.space.xs - t.space.xxs,
      height: t.layout.roundControl - t.space.xs - t.space.xxs,
      borderRadius: t.radius.pill,
      alignItems: "center",
      justifyContent: "center",
    },
    typeText: { fontWeight: "600", flexShrink: 1 },
  });
