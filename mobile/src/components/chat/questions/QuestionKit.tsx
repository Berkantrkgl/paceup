// Pacer'ın sohbette sorduğu formların ortak parçaları: kart, liste satırları,
// alttaki düğmeler ve seçiciler için sayfa sayfası (page sheet).

import DateTimePicker from "@react-native-community/datetimepicker";
import { SymbolView } from "expo-symbols";
import React from "react";
import {
  Modal,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { useTranslation } from "react-i18next";

import { AppText } from "@/components/ui/AppText";
import { intlLocale } from "@/i18n";
import { useTheme } from "@/theme/ThemeContext";
import type { Theme } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/useThemedStyles";

// ─── Kart ───────────────────────────────────────────────────

/**
 * Bir soru kartı: başlık (ve varsa adım), açıklama, içerik, altta düğmeler.
 * Yanıtlanınca kart sohbetten kalkar, yerine kullanıcının yanıt balonu gelir.
 */
export function QuestionCard({
  title,
  body,
  step,
  children,
  footer,
}: {
  title: string;
  body?: string;
  /** "1/3" gibi */
  step?: string;
  children?: React.ReactNode;
  footer?: React.ReactNode;
}) {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <View style={styles.headRow}>
          <AppText
            variant="title3"
            accessibilityRole="header"
            style={styles.title}
          >
            {title}
          </AppText>
          {step ? (
            <AppText
              variant="footnote"
              color={colors.text.secondary}
              style={styles.step}
            >
              {step}
            </AppText>
          ) : null}
        </View>
        {body ? (
          <AppText variant="subhead" color={colors.text.secondary}>
            {body}
          </AppText>
        ) : null}
      </View>
      {children}
      {footer ? <View style={styles.footer}>{footer}</View> : null}
    </View>
  );
}

/** Adımlı formda içerik değişince yumuşak geçiş. */
export function StepFade({
  id,
  children,
}: {
  id: string | number;
  children: React.ReactNode;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <Animated.View
      key={id}
      entering={FadeIn.duration(200)}
      style={styles.stepBody}
    >
      {children}
    </Animated.View>
  );
}

/**
 * Erişilebilirlik yazı boylarında (AX1 ve üstü) etiket ve değer yan yana sığmaz:
 * iOS Ayarlar gibi değer etiketin altına iner, kelimeler bölünmez.
 */
const STACK_FONT_SCALE = 1.6;
function useStacked() {
  return useWindowDimensions().fontScale >= STACK_FONT_SCALE;
}

// ─── Liste ──────────────────────────────────────────────────

/** Kartın içinde gruplu liste: satırlar arası ince çizgi. */
export function RowGroup({ children }: { children: React.ReactNode }) {
  const styles = useThemedStyles(makeStyles);
  const rows = React.Children.toArray(children).filter(Boolean);
  return (
    <View style={styles.group}>
      {rows.map((row, i) => (
        <View key={i}>
          {i > 0 ? <View style={styles.separator} /> : null}
          {row}
        </View>
      ))}
    </View>
  );
}

/** Değer satırı: etiket, sağda değer ve ok; dokununca seçici açılır. */
export function ValueRow({
  label,
  value,
  onPress,
}: {
  label: string;
  value: string;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const stacked = useStacked();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${value}`}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
    >
      <View style={stacked ? styles.stack : styles.inline}>
        <AppText variant="body" style={!stacked && styles.rowLabel}>
          {label}
        </AppText>
        <AppText
          variant="body"
          color={colors.text.secondary}
          style={styles.value}
        >
          {value}
        </AppText>
      </View>
      <SymbolView
        name="chevron.right"
        size={14}
        weight="semibold"
        tintColor={colors.text.secondary}
      />
    </Pressable>
  );
}

/**
 * Tarih satırı: iOS'un kendi kompakt tarih seçicisi (dokununca sistem takvimi açılır).
 * Kendi sayfamızı açmayız; dönen tarih yerel gece yarısına çekilir.
 */
export function DateRow({
  label,
  value,
  onChange,
  minimumDate,
  maximumDate,
}: {
  label: string;
  value: Date;
  onChange: (d: Date) => void;
  minimumDate?: Date;
  maximumDate?: Date;
}) {
  const { colors, isDark } = useTheme();
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.row}>
      <AppText variant="body" style={styles.rowLabel}>
        {label}
      </AppText>
      <DateTimePicker
        value={value}
        mode="date"
        display="compact"
        onChange={(_, d) => {
          if (d) onChange(new Date(d.getFullYear(), d.getMonth(), d.getDate()));
        }}
        minimumDate={minimumDate}
        maximumDate={maximumDate}
        themeVariant={isDark ? "dark" : "light"}
        accentColor={colors.accent}
        locale={intlLocale()}
        accessibilityLabel={label}
      />
    </View>
  );
}

/** Tek seçim satırı (iOS listesi gibi): seçili olanın sağında onay işareti. */
export function ChoiceRow({
  label,
  detail,
  selected,
  onPress,
}: {
  label: string;
  detail?: string;
  selected: boolean;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const stacked = useStacked();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
    >
      <View style={stacked ? styles.stack : styles.inline}>
        <AppText
          variant="body"
          style={[!stacked && styles.rowLabel, selected && styles.chosen]}
        >
          {label}
        </AppText>
        {detail ? (
          <AppText
            variant="subhead"
            color={colors.text.secondary}
            style={styles.value}
          >
            {detail}
          </AppText>
        ) : null}
      </View>
      <View style={styles.check}>
        {selected ? (
          <SymbolView
            name="checkmark"
            size={17}
            weight="bold"
            tintColor={colors.text.primary}
          />
        ) : null}
      </View>
    </Pressable>
  );
}

// ─── Sayfa ──────────────────────────────────────────────────

/**
 * Seçiciler için iOS sayfa sayfası: solda Vazgeç, ortada başlık, sağda Kaydet.
 * Aşağı sürükleyince kapanır (Vazgeç sayılır).
 */
export function PickerSheet({
  visible,
  title,
  onCancel,
  onSave,
  children,
}: {
  visible: boolean;
  title: string;
  onCancel: () => void;
  onSave: () => void;
  children: React.ReactNode;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="formSheet"
      onRequestClose={onCancel}
    >
      <View style={styles.sheet}>
        <View style={styles.sheetBar}>
          <Pressable onPress={onCancel} hitSlop={12} accessibilityRole="button">
            <AppText variant="body" color={colors.accent}>
              {t("questions.sheetCancel")}
            </AppText>
          </Pressable>
          <AppText variant="headline" accessibilityRole="header">
            {title}
          </AppText>
          <Pressable onPress={onSave} hitSlop={12} accessibilityRole="button">
            <AppText variant="headline" color={colors.accent}>
              {t("questions.save")}
            </AppText>
          </Pressable>
        </View>
        <View style={styles.sheetBody}>{children}</View>
      </View>
    </Modal>
  );
}

// ─── Stiller ────────────────────────────────────────────────

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    card: {
      backgroundColor: t.colors.surface,
      borderRadius: t.radius.xl,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: t.colors.borderStrong,
      padding: t.space.lg,
      gap: t.space.lg,
    },
    head: { gap: t.space.xs },
    headRow: { flexDirection: "row", alignItems: "baseline", gap: t.space.sm },
    title: { flex: 1 },
    step: { fontWeight: "600", fontVariant: ["tabular-nums"] },
    stepBody: { gap: t.space.lg },
    footer: { flexDirection: "row", gap: t.space.sm },
    group: {
      backgroundColor: t.colors.surfaceVariant,
      borderRadius: t.radius.md,
      overflow: "hidden",
    },
    // iOS listesindeki gibi soldan içeride başlayan ince çizgi
    separator: {
      position: "absolute",
      top: 0,
      left: t.space.lg,
      right: 0,
      height: StyleSheet.hairlineWidth,
      backgroundColor: t.colors.borderStrong,
      zIndex: 1,
    },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: t.space.sm,
      minHeight: t.layout.minTouch + t.space.xs,
      paddingHorizontal: t.space.lg,
      paddingVertical: t.space.sm,
    },
    rowPressed: { backgroundColor: t.colors.borderStrong },
    rowLabel: { flex: 1 },
    inline: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      gap: t.space.sm,
    },
    stack: { flex: 1, gap: t.space.xxs },
    chosen: { fontWeight: "600" },
    value: { fontVariant: ["tabular-nums"] },
    check: { width: t.space.xl, alignItems: "flex-end" },
    sheet: { flex: 1, backgroundColor: t.colors.background },
    sheetBar: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: t.layout.screenPadding,
      paddingVertical: t.space.lg,
    },
    sheetBody: { paddingHorizontal: t.layout.screenPadding, gap: t.space.lg },
  });
