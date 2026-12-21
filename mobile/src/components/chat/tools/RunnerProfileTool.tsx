// Pacer'ın "seni tanıyayım" sorusu: cinsiyet, boy, kilo, ortalama tempo.
// Onaylanınca profil kaydedilir (PATCH /users/me/) ve yanıt Pacer'a gider.

import { Picker } from "@react-native-picker/picker";
import SegmentedControl from "@react-native-segmented-control/segmented-control";
import React, { useContext, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";

import {
  PickerSheet,
  QuestionCard,
  RowGroup,
  ValueRow,
} from "@/components/chat/questions/QuestionKit";
import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { API_URL } from "@/constants/Config";
import { useTheme } from "@/theme/ThemeContext";
import type { Theme } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/useThemedStyles";
import { AuthContext } from "@/utils/authContext";

const HEIGHTS = range(140, 230);
const WEIGHTS = range(40, 160);
const PACE_MINUTES = range(3, 15);
const PACE_SECONDS = range(0, 59);

function range(from: number, to: number): number[] {
  return Array.from({ length: to - from + 1 }, (_, i) => from + i);
}

const pad = (n: number) => String(n).padStart(2, "0");

export interface RunnerProfileData {
  weight: string;
  height: string;
  gender: "male" | "female";
  /** "mm:ss" ya da "beginner" */
  pace: string;
}

interface Props {
  onSubmit: (data: object, summary: string) => void;
  initialData?: Partial<RunnerProfileData>;
}

type Editing = "height" | "weight" | "pace" | null;

export const RunnerProfileTool = ({ onSubmit, initialData }: Props) => {
  const { t } = useTranslation();
  const { getValidToken, refreshUserData } = useContext(AuthContext);
  const { colors, isDark } = useTheme();
  const styles = useThemedStyles(makeStyles);

  const initialPace =
    initialData?.pace && initialData.pace !== "beginner"
      ? initialData.pace.split(":").map(Number)
      : null;

  const [gender, setGender] = useState<"male" | "female">(
    initialData?.gender === "female" ? "female" : "male",
  );
  const [height, setHeight] = useState(Number(initialData?.height) || 175);
  const [weight, setWeight] = useState(Number(initialData?.weight) || 70);
  const [beginner, setBeginner] = useState(!initialPace);
  const [pace, setPace] = useState({
    min: initialPace?.[0] || 6,
    sec: initialPace?.[1] || 0,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Sayfa açıkken taslak; Kaydet'te asıl değere geçer
  const [editing, setEditing] = useState<Editing>(null);
  const [draftNum, setDraftNum] = useState(0);
  const [draftBeginner, setDraftBeginner] = useState(beginner);
  const [draftPace, setDraftPace] = useState(pace);

  const open = (field: Exclude<Editing, null>) => {
    if (field === "height") setDraftNum(height);
    if (field === "weight") setDraftNum(weight);
    if (field === "pace") {
      setDraftBeginner(beginner);
      setDraftPace(pace);
    }
    setEditing(field);
  };

  const saveSheet = () => {
    if (editing === "height") setHeight(draftNum);
    if (editing === "weight") setWeight(draftNum);
    if (editing === "pace") {
      setBeginner(draftBeginner);
      setPace(draftPace);
    }
    setEditing(null);
  };

  const paceText = beginner
    ? t("questions.beginner")
    : t("questions.paceValue", { pace: `${pace.min}:${pad(pace.sec)}` });

  const confirm = async () => {
    setSaving(true);
    setError(null);
    try {
      const token = await getValidToken();
      if (!token) throw new Error("token");
      const res = await fetch(`${API_URL}/users/me/`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          weight,
          height,
          gender,
          current_pace: beginner ? 0 : pace.min * 60 + pace.sec,
        }),
      });
      if (!res.ok) throw new Error(String(res.status));
      await refreshUserData();
      // Pacer'a giden yanıt eskisiyle aynı şekilde
      onSubmit(
        {
          status: "updated",
          weight: String(weight),
          height: String(height),
          gender,
          pace: beginner ? "beginner" : `${pad(pace.min)}:${pad(pace.sec)}`,
          is_beginner: beginner,
        },
        t("questions.profileSummary", {
          gender:
            gender === "male" ? t("questions.male") : t("questions.female"),
          height,
          weight,
          pace: paceText,
        }),
      );
    } catch {
      setError(t("questions.profileError"));
    } finally {
      setSaving(false);
    }
  };

  const pickerItem = { color: colors.text.primary };

  return (
    <QuestionCard
      title={t("questions.profileTitle")}
      body={t("questions.profileBody")}
      footer={
        <Button
          label={t("questions.profileConfirm")}
          icon="checkmark"
          onPress={confirm}
          loading={saving}
          style={styles.grow}
        />
      }
    >
      {/* iOS'un kendi segmented control'ü: VoiceOver ve karanlık mod hazır */}
      <SegmentedControl
        values={[t("questions.male"), t("questions.female")]}
        selectedIndex={gender === "male" ? 0 : 1}
        onChange={(e) =>
          setGender(
            e.nativeEvent.selectedSegmentIndex === 0 ? "male" : "female",
          )
        }
        appearance={isDark ? "dark" : "light"}
        style={styles.segment}
      />

      <RowGroup>
        <ValueRow
          label={t("questions.height")}
          value={t("questions.cm", { value: height })}
          onPress={() => open("height")}
        />
        <ValueRow
          label={t("questions.weight")}
          value={t("questions.kg", { value: weight })}
          onPress={() => open("weight")}
        />
        <ValueRow
          label={t("questions.pace")}
          value={paceText}
          onPress={() => open("pace")}
        />
      </RowGroup>

      {error ? (
        <AppText
          variant="subhead"
          color={colors.danger}
          accessibilityLiveRegion="polite"
        >
          {error}
        </AppText>
      ) : null}

      <PickerSheet
        visible={editing === "height" || editing === "weight"}
        title={
          editing === "weight" ? t("questions.weight") : t("questions.height")
        }
        onCancel={() => setEditing(null)}
        onSave={saveSheet}
      >
        <Picker
          selectedValue={draftNum}
          onValueChange={(v) => setDraftNum(Number(v))}
          itemStyle={pickerItem}
        >
          {(editing === "weight" ? WEIGHTS : HEIGHTS).map((n) => (
            <Picker.Item
              key={n}
              value={n}
              label={
                editing === "weight"
                  ? t("questions.kg", { value: n })
                  : t("questions.cm", { value: n })
              }
            />
          ))}
        </Picker>
      </PickerSheet>

      <PickerSheet
        visible={editing === "pace"}
        title={t("questions.pace")}
        onCancel={() => setEditing(null)}
        onSave={saveSheet}
      >
        <SegmentedControl
          values={[t("questions.knowPace"), t("questions.beginner")]}
          selectedIndex={draftBeginner ? 1 : 0}
          onChange={(e) =>
            setDraftBeginner(e.nativeEvent.selectedSegmentIndex === 1)
          }
          appearance={isDark ? "dark" : "light"}
          style={styles.segment}
        />
        {!draftBeginner ? (
          <View style={styles.paceRow}>
            <View style={styles.paceColumn}>
              <Picker
                selectedValue={draftPace.min}
                onValueChange={(v) =>
                  setDraftPace((p) => ({ ...p, min: Number(v) }))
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
                selectedValue={draftPace.sec}
                onValueChange={(v) =>
                  setDraftPace((p) => ({ ...p, sec: Number(v) }))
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
      </PickerSheet>
    </QuestionCard>
  );
};

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    grow: { flex: 1 },
    segment: { minHeight: t.layout.roundControl },
    paceRow: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
    paceColumn: { flex: 1 },
    center: { textAlign: "center" },
  });
