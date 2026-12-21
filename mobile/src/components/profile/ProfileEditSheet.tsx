// Profil satırlarının açtığı düzenleme sayfası: solda Vazgeç, sağda Kaydet.
// Her alan kendi seçicisini taşır; Kaydet sunucuya tek alanlık PATCH gönderir.

import DateTimePicker from "@react-native-community/datetimepicker";
import { Picker } from "@react-native-picker/picker";
import SegmentedControl from "@react-native-segmented-control/segmented-control";
import React, { useEffect, useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";

import { AppText } from "@/components/ui/AppText";
import {
  atNoon,
  ChoiceRow,
  GroupNote,
  PickerSheet,
  RowGroup,
} from "@/components/ui/List";
import { WeekdayCells } from "@/components/ui/WeekdayCells";
import { intlLocale } from "@/i18n";
import { fromDateKey, toDateKey } from "@/lib/workouts";
import { useTheme } from "@/theme/ThemeContext";
import type { Theme } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/useThemedStyles";
import type { UserData } from "@/utils/authContext";

export type EditField =
  | "first_name"
  | "last_name"
  | "gender"
  | "date_of_birth"
  | "height"
  | "weight"
  | "current_pace"
  | "max_runned_distance"
  | "preferred_running_days"
  | "preferred_reminder_time";

const range = (a: number, b: number) =>
  Array.from({ length: b - a + 1 }, (_, i) => a + i);
const HEIGHTS = range(140, 230);
const WEIGHTS = range(40, 160);
const DISTANCES = range(1, 100);
const PACE_MINUTES = range(3, 15);
const PACE_SECONDS = range(0, 59);
const HOURS = range(0, 23);
const GENDERS = ["male", "female", "other"] as const;

const pad = (n: number) => (n < 10 ? `0${n}` : String(n));

/** Alanın başlık anahtarı (satır etiketiyle aynı). */
export const FIELD_LABEL = {
  first_name: "profile.firstName",
  last_name: "profile.lastName",
  gender: "profile.gender",
  date_of_birth: "profile.birthDate",
  height: "profile.height",
  weight: "profile.weight",
  current_pace: "profile.pace",
  max_runned_distance: "profile.longestRun",
  preferred_running_days: "profile.runningDays",
  preferred_reminder_time: "profile.reminderTime",
} as const satisfies Record<EditField, string>;

type Draft = {
  text: string;
  num: number;
  date: Date;
  pace: { min: number; sec: number };
  paceUnknown: boolean;
  days: number[];
};

function initialDraft(field: EditField, user: UserData | null): Draft {
  const d: Draft = {
    text: "",
    num: 0,
    date: new Date(1995, 0, 1),
    pace: { min: 6, sec: 0 },
    paceUnknown: false,
    days: [],
  };
  if (!user) return d;
  switch (field) {
    case "first_name":
    case "last_name":
      d.text = user[field] ?? "";
      break;
    case "gender":
      d.text = user.gender ?? "";
      break;
    case "date_of_birth":
      if (user.date_of_birth) d.date = fromDateKey(user.date_of_birth);
      break;
    case "height":
      d.num = user.height || 175;
      break;
    case "weight":
      d.num = user.weight || 70;
      break;
    case "max_runned_distance":
      d.num = user.max_runned_distance || 5;
      break;
    case "current_pace":
      if (user.current_pace == null) {
        d.paceUnknown = true;
      } else {
        d.pace = {
          min: Math.floor(user.current_pace / 60),
          sec: user.current_pace % 60,
        };
      }
      break;
    case "preferred_running_days":
      d.days = [...(user.preferred_running_days ?? [])];
      break;
    case "preferred_reminder_time":
      d.num = parseInt((user.preferred_reminder_time ?? "09").slice(0, 2), 10);
      break;
  }
  return d;
}

/** Taslağı sunucunun beklediği tek alanlık gövdeye çevirir. */
function payload(field: EditField, d: Draft): Record<string, unknown> {
  switch (field) {
    case "first_name":
    case "last_name":
      return { [field]: d.text.trim() };
    case "gender":
      return { gender: d.text };
    case "date_of_birth":
      return { date_of_birth: toDateKey(d.date) };
    case "height":
    case "weight":
    case "max_runned_distance":
      return { [field]: d.num };
    case "current_pace":
      return {
        current_pace: d.paceUnknown ? null : d.pace.min * 60 + d.pace.sec,
      };
    case "preferred_running_days":
      return { preferred_running_days: [...d.days].sort((a, b) => a - b) };
    case "preferred_reminder_time":
      return { preferred_reminder_time: `${pad(d.num)}:00:00` };
  }
}

export function ProfileEditSheet({
  field,
  user,
  onCancel,
  onSave,
}: {
  field: EditField | null;
  user: UserData | null;
  onCancel: () => void;
  /** Gövdeyi kaydeder; başarılıysa true döner ve sayfa kapanır */
  onSave: (body: Record<string, unknown>) => Promise<boolean>;
}) {
  const { t } = useTranslation();
  const { colors, isDark } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [draft, setDraft] = useState<Draft>(() =>
    initialDraft(field ?? "first_name", user),
  );
  const [saving, setSaving] = useState(false);
  // Son açılan alan: sayfa kapanırken içerik boşalmasın
  const [shown, setShown] = useState<EditField>(field ?? "first_name");

  useEffect(() => {
    if (field) {
      setShown(field);
      setDraft(initialDraft(field, user));
      setSaving(false);
    }
    // Yalnızca sayfa açılırken taslak kurulur; arka planda gelen user tazelemesi taslağı ezmez
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [field]);

  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));
  const pickerItem = { color: colors.text.primary };

  const invalid =
    ((shown === "first_name" || shown === "last_name") && !draft.text.trim()) ||
    (shown === "gender" && !draft.text) ||
    (shown === "preferred_running_days" && draft.days.length === 0);

  const save = async () => {
    if (invalid || saving) return;
    setSaving(true);
    const ok = await onSave(payload(shown, draft));
    if (!ok) setSaving(false);
  };

  const wheel = (values: number[], label: (n: number) => string) => (
    <Picker
      selectedValue={draft.num}
      onValueChange={(v) => set({ num: Number(v) })}
      itemStyle={pickerItem}
      accessibilityLabel={t(FIELD_LABEL[shown])}
    >
      {values.map((n) => (
        <Picker.Item key={n} value={n} label={label(n)} />
      ))}
    </Picker>
  );

  const body = () => {
    switch (shown) {
      case "first_name":
      case "last_name":
        return (
          <TextInput
            value={draft.text}
            onChangeText={(text) => set({ text })}
            autoFocus
            autoCapitalize="words"
            autoCorrect={false}
            textContentType={
              shown === "first_name" ? "givenName" : "familyName"
            }
            returnKeyType="done"
            onSubmitEditing={save}
            placeholder={t(FIELD_LABEL[shown])}
            placeholderTextColor={colors.text.disabled}
            keyboardAppearance={isDark ? "dark" : "light"}
            selectionColor={colors.accent}
            accessibilityLabel={t(FIELD_LABEL[shown])}
            style={styles.input}
          />
        );
      case "gender":
        return (
          <RowGroup>
            {GENDERS.map((g) => (
              <ChoiceRow
                key={g}
                label={t(`profile.${g}`)}
                selected={draft.text === g}
                onPress={() => set({ text: g })}
              />
            ))}
          </RowGroup>
        );
      case "date_of_birth":
        return (
          <DateTimePicker
            value={atNoon(draft.date)}
            mode="date"
            display="spinner"
            maximumDate={new Date()}
            minimumDate={new Date(1920, 0, 1)}
            onChange={(_, d) => {
              if (d)
                set({
                  date: new Date(d.getFullYear(), d.getMonth(), d.getDate()),
                });
            }}
            themeVariant={isDark ? "dark" : "light"}
            textColor={colors.text.primary}
            locale={intlLocale()}
            accessibilityLabel={t("profile.birthDate")}
          />
        );
      case "height":
        return wheel(HEIGHTS, (n) => t("questions.cm", { value: n }));
      case "weight":
        return wheel(WEIGHTS, (n) => t("questions.kg", { value: n }));
      case "max_runned_distance":
        return wheel(DISTANCES, (n) => t("profile.km", { value: n }));
      case "preferred_reminder_time":
        return (
          <View>
            {wheel(HOURS, (n) => `${pad(n)}:00`)}
            <GroupNote>
              {user?.timezone
                ? t("profile.reminderNoteZone", { zone: user.timezone })
                : t("profile.reminderNote")}
            </GroupNote>
          </View>
        );
      case "preferred_running_days":
        return (
          <View>
            <WeekdayCells
              selected={draft.days}
              onToggle={(i) =>
                set({
                  days: draft.days.includes(i)
                    ? draft.days.filter((x) => x !== i)
                    : [...draft.days, i],
                })
              }
            />
            <GroupNote>{t("profile.runningDaysNote")}</GroupNote>
          </View>
        );
      case "current_pace":
        return (
          <>
            <SegmentedControl
              values={[t("questions.knowPace"), t("profile.paceUnknown")]}
              selectedIndex={draft.paceUnknown ? 1 : 0}
              onChange={(e) =>
                set({ paceUnknown: e.nativeEvent.selectedSegmentIndex === 1 })
              }
              appearance={isDark ? "dark" : "light"}
              style={styles.segment}
            />
            {!draft.paceUnknown ? (
              <View style={styles.paceRow}>
                <View style={styles.paceColumn}>
                  <Picker
                    selectedValue={draft.pace.min}
                    onValueChange={(v) =>
                      set({ pace: { ...draft.pace, min: Number(v) } })
                    }
                    itemStyle={pickerItem}
                    accessibilityLabel={t("questions.minutes")}
                  >
                    {PACE_MINUTES.map((n) => (
                      <Picker.Item key={n} value={n} label={String(n)} />
                    ))}
                  </Picker>
                  <AppText
                    variant="footnote"
                    color={colors.text.secondary}
                    style={styles.center}
                  >
                    {t("questions.minutes")}
                  </AppText>
                </View>
                <AppText variant="title2">:</AppText>
                <View style={styles.paceColumn}>
                  <Picker
                    selectedValue={draft.pace.sec}
                    onValueChange={(v) =>
                      set({ pace: { ...draft.pace, sec: Number(v) } })
                    }
                    itemStyle={pickerItem}
                    accessibilityLabel={t("questions.seconds")}
                  >
                    {PACE_SECONDS.map((n) => (
                      <Picker.Item key={n} value={n} label={pad(n)} />
                    ))}
                  </Picker>
                  <AppText
                    variant="footnote"
                    color={colors.text.secondary}
                    style={styles.center}
                  >
                    {t("questions.seconds")}
                  </AppText>
                </View>
              </View>
            ) : null}
          </>
        );
    }
  };

  return (
    <PickerSheet
      visible={field !== null}
      title={t(FIELD_LABEL[shown])}
      onCancel={onCancel}
      onSave={save}
      saveDisabled={invalid || saving}
      centered
      keyboard={shown === "first_name" || shown === "last_name"}
    >
      {body()}
    </PickerSheet>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    input: {
      ...t.type.title3,
      color: t.colors.text.primary,
      backgroundColor: t.colors.surfaceVariant,
      borderRadius: t.radius.md,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: t.colors.borderStrong,
      paddingHorizontal: t.space.md,
      paddingVertical: t.space.md,
      minHeight: t.layout.minTouch,
    },
    segment: { minHeight: t.layout.roundControl },
    paceRow: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
    paceColumn: { flex: 1 },
    center: { textAlign: "center" },
  });
