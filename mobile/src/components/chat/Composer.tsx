import { SymbolView } from "expo-symbols";
import React, { forwardRef } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";

import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { useTheme } from "@/theme/ThemeContext";
import type { Theme } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/useThemedStyles";

/** Giriş metni en fazla bu kadar büyür (AX boylarında yer tutucu kesilmesin). */
const COMPOSER_MAX_SCALE = 1.4;

type Props = {
  value: string;
  onChange: (text: string) => void;
  onSend: () => void;
  onFocus?: () => void;
  /** Pacer yazıyor ya da bir form yanıt bekliyor */
  mode: "ready" | "waiting" | "tool";
  /** Ücretsiz hakkın sonuna yaklaşıldı: girişin üstünde sessiz bir satır */
  quotaLow: boolean;
  /** Ücretsiz hak bitti: giriş yerine açıklama ve Premium */
  blocked: boolean;
  onPremium: () => void;
  /** "Bir sorum var" chip'i girişe odaklanır */
  inputRef?: React.Ref<TextInput>;
  /** Sohbet varsa girişin solunda "Yeni sohbet" düğmesi */
  onNewChat?: () => void;
  /**
   * Altta bırakılacak boşluk: klavye kapalıyken sekme çubuğu + ev göstergesi,
   * açıkken 0 (kutu klavyenin hemen üstüne oturur).
   */
  bottomInset?: number;
};

/**
 * Sekme çubuğunun hemen üstünde sabit giriş. Gönder diski yalnızca metin varken
 * turuncu: ekrandaki tek aksiyon.
 */
export const Composer = forwardRef<View, Props>(function Composer(
  {
    value,
    onChange,
    onSend,
    onFocus,
    mode,
    quotaLow,
    blocked,
    onPremium,
    inputRef,
    onNewChat,
    bottomInset = 0,
  },
  ref,
) {
  const { t } = useTranslation();
  const { colors, isDark, theme } = useTheme();
  const styles = useThemedStyles(makeStyles);

  if (blocked) {
    return (
      <View
        ref={ref}
        style={[
          styles.bar,
          styles.blocked,
          { paddingBottom: theme.space.md + bottomInset },
        ]}
      >
        <AppText variant="subhead" color={colors.text.secondary}>
          {t("plans.quotaBlocked")}
        </AppText>
        <Button
          label={t("plans.goPremium")}
          icon="bolt.fill"
          onPress={onPremium}
        />
      </View>
    );
  }

  const editable = mode === "ready";
  const canSend = editable && value.trim().length > 0;
  const placeholder =
    mode === "waiting"
      ? t("plans.composerWaiting")
      : mode === "tool"
        ? t("plans.composerTool")
        : t("plans.composerPlaceholder");

  return (
    <View
      ref={ref}
      style={[styles.bar, { paddingBottom: theme.space.sm + bottomInset }]}
    >
      {quotaLow ? (
        <View style={styles.quota}>
          <AppText
            variant="footnote"
            color={colors.text.secondary}
            style={styles.quotaText}
          >
            {t("plans.quotaLow")}
          </AppText>
          <Pressable
            onPress={onPremium}
            hitSlop={12}
            accessibilityRole="button"
          >
            <AppText
              variant="footnote"
              color={colors.accent}
              style={styles.quotaLink}
            >
              {t("plans.goPremium")}
            </AppText>
          </Pressable>
        </View>
      ) : null}

      <View style={styles.row}>
        {onNewChat ? (
          <Pressable
            onPress={onNewChat}
            disabled={mode === "waiting"}
            accessibilityRole="button"
            accessibilityLabel={t("plans.newChatA11y")}
            accessibilityState={{ disabled: mode === "waiting" }}
            hitSlop={4}
            style={({ pressed }) => [
              styles.side,
              pressed && styles.sidePressed,
              mode === "waiting" && styles.sideOff,
            ]}
          >
            <SymbolView
              name="square.and.pencil"
              size={18}
              weight="semibold"
              tintColor={colors.text.primary}
            />
          </Pressable>
        ) : null}
        <TextInput
          ref={inputRef}
          value={value}
          onChangeText={onChange}
          onFocus={onFocus}
          editable={editable}
          multiline
          placeholder={placeholder}
          placeholderTextColor={colors.text.secondary}
          selectionColor={colors.accent}
          keyboardAppearance={isDark ? "dark" : "light"}
          accessibilityLabel={t("plans.composerPlaceholder")}
          // Messages gibi: en büyük yazı boylarında giriş ekranı kaplamasın
          maxFontSizeMultiplier={COMPOSER_MAX_SCALE}
          style={styles.input}
        />
        <Pressable
          onPress={onSend}
          disabled={!canSend}
          accessibilityRole="button"
          accessibilityLabel={t("plans.sendA11y")}
          accessibilityState={{ disabled: !canSend }}
          hitSlop={4}
          style={({ pressed }) => [
            styles.send,
            canSend ? styles.sendOn : styles.sendOff,
            pressed && canSend && styles.sendPressed,
          ]}
        >
          <SymbolView
            name="arrow.up"
            size={17}
            weight="bold"
            tintColor={canSend ? colors.white : colors.text.disabled}
          />
        </Pressable>
      </View>
    </View>
  );
});

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    bar: {
      backgroundColor: t.colors.background,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: t.colors.border,
      paddingHorizontal: t.layout.screenPadding,
      paddingVertical: t.space.sm,
      gap: t.space.sm,
    },
    blocked: { paddingVertical: t.space.md, gap: t.space.md },
    quota: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "baseline",
      columnGap: t.space.sm,
    },
    quotaText: { flexShrink: 1 },
    quotaLink: { fontWeight: "600" },
    row: { flexDirection: "row", alignItems: "flex-end", gap: t.space.sm },
    input: {
      flex: 1,
      ...t.type.body,
      color: t.colors.text.primary,
      backgroundColor: t.colors.surface,
      borderRadius: t.radius.xl,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: t.colors.borderStrong,
      paddingHorizontal: t.space.lg,
      // Tek satırda 44 pt; çok satırda büyür, sonra kayar
      paddingTop: (t.layout.minTouch - t.type.body.lineHeight) / 2,
      paddingBottom: (t.layout.minTouch - t.type.body.lineHeight) / 2,
      minHeight: t.layout.minTouch,
      maxHeight: t.layout.composerMax,
    },
    send: {
      width: t.layout.minTouch,
      height: t.layout.minTouch,
      borderRadius: t.layout.minTouch / 2,
      alignItems: "center",
      justifyContent: "center",
    },
    side: {
      width: t.layout.minTouch,
      height: t.layout.minTouch,
      borderRadius: t.layout.minTouch / 2,
      backgroundColor: t.colors.surface,
      alignItems: "center",
      justifyContent: "center",
    },
    sidePressed: { backgroundColor: t.colors.surfaceVariant },
    sideOff: { opacity: 0.45 },
    sendOn: { backgroundColor: t.colors.accent },
    sendOff: { backgroundColor: t.colors.surfaceVariant },
    sendPressed: { opacity: 0.8 },
  });
