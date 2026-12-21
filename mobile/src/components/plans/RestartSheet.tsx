// "Yeniden başlat": planı seçilen tarihten kopyalar (POST /programs/:id/restart/).
// Bugünden itibaren herhangi bir gün seçilir: üstte kısa yollar (Bugün, Yarın, planın kendi
// başlangıç günü), altında başka bir gün için tek tarih satırı. Hafta günü değişirse koşu
// günleri de kayar.

import React, { useContext, useEffect, useMemo, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";

import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { DateRow, RowGroup } from "@/components/ui/List";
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

type Props = {
  visible: boolean;
  program: Program;
  /** Şu an aktif olan başka plan varsa adı: arşive kalkacağı söylenir */
  activeTitle?: string;
  onClose: () => void;
  onDone: (created: Program) => void;
};

/** Kısa yollar: bugün, yarın, sonraki pazartesi ve planın kendi başlangıç gününün bir sonraki tarihi. */
function shortcuts(program: Program, today: string) {
  const tomorrow = addDays(today, 1);
  const weekday = fromDateKey(program.start_date).getDay();
  const gap = (weekday - fromDateKey(today).getDay() + 7) % 7;
  const planDay = addDays(today, gap);
  // Bugün pazartesiyse bir sonraki hafta
  const nextMonday = addDays(today, (8 - fromDateKey(today).getDay()) % 7 || 7);
  return { today, tomorrow, nextMonday, planDay };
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

  const today = toDateKey(new Date());
  const quick = useMemo(() => shortcuts(program, today), [program, today]);
  const [start, setStart] = useState(quick.tomorrow);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Her açılışta temiz: yarın seçili, eski hata yok
  useEffect(() => {
    if (visible) {
      setStart(quick.tomorrow);
      setError(null);
    }
  }, [visible, quick]);

  // Planın şekli yeni tarihlerle: henüz hiçbiri koşulmadı, hepsi boş çubuk
  const shape = useMemo(
    () =>
      planWeeks(program, program.workouts ?? [], "0000-00-00").map((w) => ({
        ...w,
        doneKm: 0,
      })),
    [program],
  );

  const fmt = (key: string, opts: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(intlLocale(), opts).format(fromDateKey(key));
  // Cümle içinde gün adı küçük harf (TR: "pazartesi"); i/İ için dile göre
  // Yeni tarihlerle ilk hafta: ne koşulacak, hangi gün
  const offset = daysBetween(program.start_date, start);
  const firstWeek = (shape[0]?.runs ?? []).map((w) => ({
    ...w,
    scheduled_date: addDays(w.scheduled_date, offset),
  }));

  const dayLabel = (key: string) =>
    fmt(key, { weekday: "short", day: "numeric", month: "short" });
  // Aynı güne denk gelenler tek çip olur (ör. yarın pazartesiyse); tarih sırasıyla
  const options = [
    { key: quick.today, label: t("planDetail.restartToday") },
    { key: quick.tomorrow, label: t("planDetail.restartTomorrow") },
    ...[quick.nextMonday, quick.planDay]
      .sort()
      .map((key) => ({ key, label: dayLabel(key) })),
  ].filter((o, i, all) => all.findIndex((x) => x.key === o.key) === i);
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
          </View>

          <View style={styles.chips} accessibilityRole="radiogroup">
            {options.map((o) => (
              <Chip
                key={o.key}
                label={o.label}
                selected={o.key === start}
                onPress={() => setStart(o.key)}
              />
            ))}
          </View>

          {/* Başka bir gün: iOS'un küçük tarih düğmesi, basınca takvim açılır */}
          <RowGroup tone="surface">
            <DateRow
              label={t("planDetail.restartStart")}
              value={fromDateKey(start)}
              onChange={(d) => setStart(toDateKey(d))}
              minimumDate={fromDateKey(today)}
            />
          </RowGroup>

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
