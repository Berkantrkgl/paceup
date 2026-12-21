import { LinearGradient } from "expo-linear-gradient";
import { SymbolView } from "expo-symbols";
import React, { useEffect, useMemo, useState } from "react";
import Animated, { FadeIn } from "react-native-reanimated";
import { Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";

import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { WorkoutTypeTag } from "@/components/ui/WorkoutTypeMark";
import { intlLocale } from "@/i18n";
import { daysBetween, previewReschedule } from "@/lib/plan";
import { fromDateKey, type Workout } from "@/lib/workouts";
import { useTheme } from "@/theme/ThemeContext";
import { opacity, withAlpha, type Theme } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/useThemedStyles";

export type RescheduleResult = { ok: true } | { ok: false; message: string };

type Props = {
  visible: boolean;
  /** Sunucunun taşıyacağı kaçan zincir (en eskisi başta) */
  missed: Workout[];
  /** Planın bütün antrenmanları: sonucun önizlemesi için */
  workouts: Workout[];
  /** Seçilebilecek başlangıç günleri */
  days: string[];
  endKey: string;
  /** Ücretsiz kullanıcının bu ayki kalan hakkı; premium'da null */
  remaining: number | null;
  todayKey: string;
  onClose: () => void;
  onConfirm: (startKey: string) => Promise<RescheduleResult>;
};

/**
 * "Ne zaman koşalım?" — kaçan koşu(lar) seçilen güne taşınır, plan arkasından kayar.
 * Seçim değiştikçe sonucu (planın uzayıp uzamadığı, son gün, sıradaki uzun koşu) gösterir.
 */
export function RescheduleSheet({
  visible,
  missed,
  workouts,
  days,
  endKey,
  remaining,
  todayKey,
  onClose,
  onConfirm,
}: Props) {
  const { t } = useTranslation();
  const { colors, theme } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [picked, setPicked] = useState<string | null>(days[0] ?? null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Açılışta ilk gün seçili gelir; sheet veri yüklenmeden açıldıysa liste gelince seçilir
  const daysKey = days.join(",");
  useEffect(() => {
    if (visible) setError(null);
  }, [visible]);
  useEffect(() => {
    if (visible && (!picked || !days.includes(picked)))
      setPicked(days[0] ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, daysKey]);

  const locale = intlLocale();
  const short = new Intl.DateTimeFormat(locale, {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
  const weekdayLong = new Intl.DateTimeFormat(locale, { weekday: "long" });
  const num = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });

  const preview = useMemo(
    () => (picked ? previewReschedule(workouts, todayKey, picked) : null),
    [workouts, todayKey, picked],
  );

  // Sonuç: plan kaç gün uzar, son gün, (değiştiyse) sıradaki uzun koşunun günü
  const outcome = useMemo(() => {
    if (!preview) return null;
    const extra = daysBetween(endKey, preview.newEndKey);
    const fmt = (k: string) => short.format(fromDateKey(k));
    const title =
      extra > 0
        ? t("reschedule.longer", { count: extra })
        : t("reschedule.sameEnd");
    const lines = [
      extra > 0
        ? t("reschedule.endChange", {
            from: fmt(endKey),
            to: fmt(preview.newEndKey),
          })
        : t("reschedule.endSame", { date: fmt(endKey) }),
    ];
    const long = preview.moves.find(
      (m) =>
        m.workout.workout_type === "long" &&
        m.workout.scheduled_date >= todayKey,
    );
    if (long && long.toKey !== long.workout.scheduled_date) {
      const from = fromDateKey(long.workout.scheduled_date).getDay();
      const to = fromDateKey(long.toKey).getDay();
      if (from !== to)
        lines.push(t("reschedule.longRun", { to: fmt(long.toKey) }));
    }
    return { title, lines };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preview, endKey, todayKey, t]);

  const confirm = async () => {
    if (!picked) return;
    setSaving(true);
    setError(null);
    const res = await onConfirm(picked);
    setSaving(false);
    if (!res.ok) setError(res.message);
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
          <View style={styles.titleGroup}>
            <AppText variant="largeTitle" accessibilityRole="header">
              {t("reschedule.title")}
            </AppText>
            <AppText variant="body" color={colors.text.secondary}>
              {t("reschedule.body", { count: missed.length })}
            </AppText>
          </View>

          <Section label={t("reschedule.missedHeader")}>
            <View style={styles.stack}>
              {missed.map((w) => (
                <LinearGradient
                  key={w.id}
                  colors={[
                    withAlpha(colors.workout[w.workout_type], opacity.wash),
                    withAlpha(colors.workout[w.workout_type], 0),
                  ]}
                  locations={[0, 0.8]}
                  style={styles.missedCard}
                >
                  <View
                    accessible
                    accessibilityLabel={`${w.title}, ${t(`workoutType.${w.workout_type}`)}, ${num.format(w.planned_distance)} ${t("common.km")}, ${t("reschedule.missedOn", { date: weekdayLong.format(fromDateKey(w.scheduled_date)) })}`}
                    style={styles.missedInner}
                  >
                    <WorkoutTypeTag type={w.workout_type} />
                    <AppText variant="title2">
                      {`${w.title} · ${num.format(w.planned_distance)}\u00A0${t("common.km")}`}
                    </AppText>
                    <View style={styles.missedLine}>
                      <SymbolView
                        name="xmark.circle.fill"
                        size={14}
                        tintColor={colors.danger}
                      />
                      <AppText
                        variant="footnote"
                        color={colors.danger}
                        style={styles.bold}
                      >
                        {t("reschedule.missedOn", {
                          date: short.format(fromDateKey(w.scheduled_date)),
                        })}
                      </AppText>
                    </View>
                  </View>
                </LinearGradient>
              ))}
            </View>
          </Section>

          <Section label={t("reschedule.startHeader")}>
            {/* Ana Sayfa'nın gün haplarıyla aynı dil: seçili gün açık dolgu */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.pillScroller}
              contentContainerStyle={styles.pills}
              accessibilityRole="radiogroup"
            >
              {days.map((key) => {
                const d = fromDateKey(key);
                const on = key === picked;
                const ink = on ? colors.background : colors.text.primary;
                const dim = on ? colors.background : colors.text.secondary;
                const sub =
                  key === todayKey
                    ? t("home.today")
                    : new Intl.DateTimeFormat(locale, {
                        month: "short",
                      }).format(d);
                return (
                  <Pressable
                    key={key}
                    onPress={() => setPicked(key)}
                    disabled={saving}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                    accessibilityLabel={
                      (key === todayKey ? `${t("home.today")}, ` : "") +
                      new Intl.DateTimeFormat(locale, {
                        weekday: "long",
                        day: "numeric",
                        month: "long",
                      }).format(d)
                    }
                    style={[styles.pill, on && styles.pillOn]}
                  >
                    <AppText
                      variant="caption2"
                      color={dim}
                      style={styles.bold}
                      maxFontSizeMultiplier={1.3}
                    >
                      {new Intl.DateTimeFormat(locale, { weekday: "short" })
                        .format(d)
                        .toLocaleUpperCase(locale)}
                    </AppText>
                    <AppText
                      variant="headline"
                      color={ink}
                      maxFontSizeMultiplier={1.4}
                    >
                      {d.getDate()}
                    </AppText>
                    <AppText
                      variant="caption2"
                      color={dim}
                      maxFontSizeMultiplier={1.3}
                    >
                      {sub}
                    </AppText>
                  </Pressable>
                );
              })}
            </ScrollView>
          </Section>

          {outcome ? (
            <Animated.View
              key={picked ?? "none"}
              entering={FadeIn.duration(theme.motion.duration.fast)}
              style={styles.outcome}
              accessible
              accessibilityLiveRegion="polite"
            >
              <SymbolView
                name="arrow.triangle.2.circlepath"
                size={18}
                tintColor={colors.text.primary}
                weight="semibold"
              />
              <View style={styles.flex}>
                <AppText variant="headline">{outcome.title}</AppText>
                {outcome.lines.map((l) => (
                  <AppText
                    key={l}
                    variant="subhead"
                    color={colors.text.secondary}
                  >
                    {l}
                  </AppText>
                ))}
              </View>
            </Animated.View>
          ) : null}

          {remaining != null ? (
            <AppText
              variant="footnote"
              color={colors.text.secondary}
              style={styles.note}
            >
              {t("reschedule.remaining", { count: remaining })}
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

        {/* Aksiyon altta sabit: gün seçerken parmak ekranın altında kalır */}
        <View style={styles.footer}>
          <Button
            label={t("reschedule.confirm")}
            icon="calendar.badge.clock"
            onPress={confirm}
            disabled={!picked}
            loading={saving}
          />
        </View>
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
      gap: t.space.xl,
      paddingBottom: t.space.xl,
    },
    titleGroup: { gap: t.space.sm },
    section: { gap: t.space.sm },
    sectionLabel: { fontWeight: "600" },
    bold: { fontWeight: "700" },
    flex: { flex: 1, gap: t.space.xxs },
    stack: { gap: t.space.sm },
    missedCard: {
      backgroundColor: t.colors.surface,
      borderRadius: t.radius.xl,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: t.colors.borderStrong,
      overflow: "hidden",
    },
    missedInner: { padding: t.space.lg, gap: t.space.sm },
    missedLine: { flexDirection: "row", alignItems: "center", gap: t.space.xs },
    // Haplar ekran kenarına kadar kayar: kesilen son hap "sağda daha var" der
    pillScroller: { marginHorizontal: -t.layout.screenPadding },
    pills: { gap: t.space.xs, paddingHorizontal: t.layout.screenPadding },
    pill: {
      minWidth: t.layout.minTouch + t.space.md,
      alignItems: "center",
      gap: t.space.xxs,
      paddingVertical: t.space.sm,
      paddingHorizontal: t.space.sm,
      borderRadius: t.radius.md,
      backgroundColor: t.colors.surface,
    },
    pillOn: { backgroundColor: t.colors.text.primary },
    outcome: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: t.space.md,
      padding: t.space.lg,
      borderRadius: t.radius.lg,
      backgroundColor: t.colors.surface,
    },
    note: { paddingHorizontal: t.space.lg },
    footer: {
      paddingHorizontal: t.layout.screenPadding,
      paddingTop: t.space.sm,
      paddingBottom: t.space.xxl,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: t.colors.border,
      backgroundColor: t.colors.background,
    },
  });
