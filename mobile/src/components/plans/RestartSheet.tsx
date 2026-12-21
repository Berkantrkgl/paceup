// "Yeniden başlat": planı seçilen tarihten kopyalar (POST /programs/:id/restart/).
// Seçenekler planın kendi başlangıç günüdür (ör. her zaman pazartesi): koşu günleri kaymaz.

import React, { useContext, useEffect, useMemo, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";

import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { API_URL } from "@/constants/Config";
import { intlLocale } from "@/i18n";
import { addDays, daysBetween, planWeeks } from "@/lib/plan";
import { fromDateKey, toDateKey, type Program } from "@/lib/workouts";
import { useTheme } from "@/theme/ThemeContext";
import type { Theme } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/useThemedStyles";
import { AuthContext } from "@/utils/authContext";

import { DayMark } from "@/components/home/WeekStrip";

import { PlanBars } from "./PlanBars";

/** Kaç başlangıç seçeneği gösterilir (art arda haftalar). */
const OPTIONS = 3;

type Props = {
  visible: boolean;
  program: Program;
  /** Şu an aktif olan başka plan varsa adı: arşive kalkacağı söylenir */
  activeTitle?: string;
  onClose: () => void;
  onDone: (created: Program) => void;
};

/** Yarından sonraki ilk "aynı gün" ve onu izleyen haftalar. */
function startOptions(program: Program): string[] {
  const weekday = fromDateKey(program.start_date).getDay();
  const tomorrow = addDays(toDateKey(new Date()), 1);
  const gap = (weekday - fromDateKey(tomorrow).getDay() + 7) % 7;
  const first = addDays(tomorrow, gap);
  return Array.from({ length: OPTIONS }, (_, i) => addDays(first, i * 7));
}

export function RestartSheet({
  visible,
  program,
  activeTitle,
  onClose,
  onDone,
}: Props) {
  const { t } = useTranslation();
  const { getValidToken } = useContext(AuthContext);
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);

  const options = useMemo(() => startOptions(program), [program]);
  const [start, setStart] = useState(options[0]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Her açılışta temiz: ilk seçenek, eski hata yok
  useEffect(() => {
    if (visible) {
      setStart(options[0]);
      setError(null);
    }
  }, [visible, options]);

  // Planın şekli yeni tarihlerle: henüz hiçbiri koşulmadı, hepsi boş çubuk
  const shape = useMemo(() => {
    const all = planWeeks(program, program.workouts ?? [], "0000-00-00").map(
      (w) => ({ ...w, doneKm: 0 }),
    );
    let end = all.length;
    while (end > 1 && all[end - 1].plannedKm === 0) end--;
    return all.slice(0, end);
  }, [program]);

  const fmt = (key: string, opts: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(intlLocale(), opts).format(fromDateKey(key));
  // Cümle içinde gün adı küçük harf (TR: "pazartesi"); i/İ için dile göre
  // Yeni tarihlerle ilk hafta: ne koşulacak, hangi gün
  const offset = daysBetween(program.start_date, start);
  const firstWeek = (shape[0]?.runs ?? []).map((w) => ({
    ...w,
    scheduled_date: addDays(w.scheduled_date, offset),
  }));

  const weekday = fmt(program.start_date, {
    weekday: "long",
  }).toLocaleLowerCase(intlLocale());
  const end = addDays(start, daysBetween(program.start_date, program.end_date));

  const go = async () => {
    setBusy(true);
    setError(null);
    try {
      const token = await getValidToken();
      if (!token) throw new Error("token");
      const res = await fetch(`${API_URL}/programs/${program.id}/restart/`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ start_date: start }),
      });
      if (!res.ok) throw new Error(String(res.status));
      onDone(await res.json());
    } catch {
      setError(t("planDetail.restartError"));
    } finally {
      setBusy(false);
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
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.head}>
            <AppText variant="largeTitle" accessibilityRole="header">
              {t("planDetail.restartTitle")}
            </AppText>
            <AppText variant="subhead" color={colors.text.secondary}>
              {t("planDetail.restartBody", { weekday })}
            </AppText>
          </View>

          <View style={styles.chips} accessibilityRole="radiogroup">
            {options.map((key) => (
              <Chip
                key={key}
                label={fmt(key, { day: "numeric", month: "long" })}
                selected={key === start}
                onPress={() => setStart(key)}
              />
            ))}
          </View>

          <View style={styles.card}>
            <View style={styles.summary}>
              <AppText variant="headline">{program.title}</AppText>
              <AppText variant="subhead" color={colors.text.secondary}>
                {t("planDetail.restartSummary", {
                  weeks: program.duration_weeks,
                  start: fmt(start, { day: "numeric", month: "short" }),
                  end: fmt(end, {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                  }),
                })}
              </AppText>
            </View>
            <PlanBars weeks={shape} currentWeek={null} />
          </View>

          {firstWeek.length ? (
            <View style={styles.firstWeek}>
              <AppText variant="headline">{t("planDetail.firstWeek")}</AppText>
              <View style={styles.list}>
                {firstWeek.map((w, i) => (
                  <View
                    key={w.id}
                    style={[styles.run, i > 0 && styles.separated]}
                  >
                    <DayMark
                      day={{
                        key: w.scheduled_date,
                        date: fromDateKey(w.scheduled_date),
                        workout: w,
                        status: "scheduled",
                      }}
                    />
                    <View style={styles.grow}>
                      <AppText variant="body">
                        {t(`workoutType.${w.workout_type}`)}
                      </AppText>
                      <AppText variant="footnote" color={colors.text.secondary}>
                        {fmt(w.scheduled_date, {
                          weekday: "long",
                          day: "numeric",
                          month: "short",
                        })}
                      </AppText>
                    </View>
                    <AppText
                      variant="subhead"
                      color={colors.text.secondary}
                      style={styles.tabular}
                    >
                      {t("planDetail.runKm", {
                        km: new Intl.NumberFormat(intlLocale(), {
                          maximumFractionDigits: 1,
                        }).format(w.planned_distance || 0),
                      })}
                    </AppText>
                  </View>
                ))}
              </View>
            </View>
          ) : null}

          {activeTitle ? (
            <AppText variant="footnote" color={colors.text.secondary}>
              {t("planDetail.restartReplaces", { title: activeTitle })}
            </AppText>
          ) : null}

          {error ? (
            <AppText
              variant="subhead"
              color={colors.danger}
              accessibilityLiveRegion="polite"
            >
              {error}
            </AppText>
          ) : null}
        </ScrollView>

        {/* Seçim dokunarak yapılır: düğme altta sabit (DESIGN: sayfa altbilgisi) */}
        <View style={styles.footer}>
          <Button
            label={t("planDetail.restartGo")}
            icon="arrow.clockwise"
            onPress={go}
            loading={busy}
          />
        </View>
      </View>
    </Modal>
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
    body: { padding: t.layout.screenPadding, gap: t.space.lg },
    head: { gap: t.space.xs },
    chips: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm },
    card: {
      backgroundColor: t.colors.surface,
      borderRadius: t.radius.lg,
      padding: t.space.lg,
      gap: t.space.lg,
    },
    summary: { gap: t.space.xxs },
    firstWeek: { gap: t.space.sm },
    list: {
      backgroundColor: t.colors.surface,
      borderRadius: t.radius.lg,
      overflow: "hidden",
    },
    run: {
      flexDirection: "row",
      alignItems: "center",
      gap: t.space.md,
      minHeight: t.layout.minTouch + t.space.sm,
      paddingHorizontal: t.space.lg,
      paddingVertical: t.space.xs,
    },
    separated: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: t.colors.border,
    },
    grow: { flex: 1 },
    tabular: { fontVariant: ["tabular-nums"] },
    footer: {
      paddingHorizontal: t.layout.screenPadding,
      paddingTop: t.space.md,
      paddingBottom: t.space.xxl,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: t.colors.border,
      backgroundColor: t.colors.background,
    },
  });
