import { SymbolView } from "expo-symbols";
import React, { memo, useEffect, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import Markdown from "react-native-markdown-display";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { useTranslation } from "react-i18next";

import { AppText } from "@/components/ui/AppText";
import { Chip } from "@/components/ui/Chip";
import { PACER_AVATAR_SIZE, PacerAvatar } from "@/components/ui/PacerAvatar";
import { PaceSpinner } from "@/components/ui/PaceSpinner";
import { useTheme } from "@/theme/ThemeContext";
import { space, type Theme } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/useThemedStyles";
import type { NoticeKind } from "@/types/plans";

/** Pacer'ın metni, kartları ve chip'leri bu kadar içeriden başlar (disk + boşluk). */
export const PACER_INDENT = PACER_AVATAR_SIZE + space.md;

/** Bekleme satırındaki cümle bu aralıkla değişir. */
const WORKING_CYCLE_MS = 3000;

// ─── Kullanıcı ──────────────────────────────────────────────

export const UserBubble = memo(function UserBubble({ text }: { text: string }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.userRow}>
      <View style={styles.userBubble}>
        <AppText variant="body" selectable>
          {text}
        </AppText>
      </View>
    </View>
  );
});

// ─── Pacer ──────────────────────────────────────────────────

/**
 * Pacer'ın satırı: balon yok, diskin yanında düz mürekkep metin.
 * memo: akış sırasında yalnızca akan satır yeniden çizilir; diğerlerinin
 * Markdown'ı her token'da yeniden ayrıştırılmaz.
 */
export const PacerLine = memo(function PacerLine({
  text,
  continued,
}: {
  text: string;
  /** Önceki satır da Pacer'ınsa disk tekrar çizilmez, araya küçük boşluk girer */
  continued?: boolean;
}) {
  const { theme } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const md = useMemo(() => markdownStyles(theme), [theme]);
  return (
    <View style={[styles.pacerRow, continued && styles.continued]}>
      <PacerMark continued={continued} />
      <View style={styles.pacerText}>
        <Markdown style={md}>{text}</Markdown>
      </View>
    </View>
  );
});

/** Pacer'ın yerel selamı (sunucuya gitmez, kota harcamaz) ve chip'leri. */
export function PacerGreeting({
  text,
  chips,
}: {
  text: string;
  chips?: { label: string; onPress: () => void }[];
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.block}>
      <View style={styles.pacerRow}>
        <PacerAvatar />
        <AppText variant="body" style={styles.pacerPlain}>
          {text}
        </AppText>
      </View>
      {chips?.length ? (
        <View style={styles.chips}>
          {chips.map((c) => (
            <Chip key={c.label} label={c.label} onPress={c.onPress} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

export function TypingRow({ continued }: { continued?: boolean }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  return (
    <View
      style={[styles.pacerRow, continued && styles.continued]}
      accessible
      accessibilityLabel={t("plans.typingA11y")}
    >
      {/* Yazarken diskin yerinde tavşan zıplar: satırda tek tavşan; metin gelince disk döner */}
      <View style={styles.spinnerSlot}>
        <PaceSpinner size="small" color={colors.text.secondary} />
      </View>
    </View>
  );
}

/** Plan üretilirken (~30 sn): zıplayan tavşan ve sırayla değişen bir cümle. */
export function WorkingRow({
  continued,
  change,
}: {
  continued?: boolean;
  /** Aktif plan değiştiriliyor (kurulmuyor) */
  change?: boolean;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const lines = t(change ? "plans.workingChange" : "plans.working", {
    returnObjects: true,
  }) as string[];
  const [i, setI] = useState(0);

  useEffect(() => {
    const id = setInterval(
      () => setI((n) => (n + 1) % lines.length),
      WORKING_CYCLE_MS,
    );
    return () => clearInterval(id);
  }, [lines.length]);

  return (
    <View
      style={[styles.working, continued && styles.continued]}
      accessibilityLiveRegion="polite"
    >
      <PaceSpinner size="small" color={colors.text.secondary} />
      <Animated.View
        key={i}
        entering={FadeIn.duration(250)}
        exiting={FadeOut.duration(150)}
        style={styles.workingText}
      >
        <AppText variant="subhead" color={colors.text.secondary}>
          {lines[i]}
        </AppText>
      </Animated.View>
    </View>
  );
}

/** Pacer'ın diski; arka arkaya satırlarda yalnızca ilkinde, sonrakilerde aynı genişlikte boşluk. */
function PacerMark({ continued }: { continued?: boolean }) {
  const styles = useThemedStyles(makeStyles);
  return continued ? <View style={styles.markSpace} /> : <PacerAvatar />;
}

// ─── Uyarı ──────────────────────────────────────────────────

const NOTICE_TEXT: Record<NoticeKind, string> = {
  quota: "plans.errorQuota",
  tooLong: "plans.errorTooLong",
  rateLimit: "plans.errorRateLimit",
  connection: "plans.errorConnection",
  server: "plans.errorServer",
};

/** Sohbet içi uyarı: ne oldu ve ne yapılır. Tekrar dene ya da Premium chip'iyle. */
export function NoticeRow({
  kind,
  onRetry,
  onPremium,
  continued,
}: {
  kind: NoticeKind;
  continued?: boolean;
  onRetry: () => void;
  onPremium: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const action =
    kind === "quota"
      ? { label: t("plans.goPremium"), onPress: onPremium }
      : kind === "tooLong"
        ? null
        : { label: t("common.retry"), onPress: onRetry };

  return (
    <View
      style={[styles.block, continued && styles.continued]}
      accessibilityLiveRegion="polite"
    >
      <View style={styles.notice}>
        <SymbolView
          name="exclamationmark.circle"
          size={17}
          weight="semibold"
          tintColor={colors.text.secondary}
        />
        <AppText
          variant="subhead"
          color={colors.text.secondary}
          style={styles.noticeText}
        >
          {t(NOTICE_TEXT[kind] as any)}
        </AppText>
      </View>
      {action ? (
        <View style={styles.chips}>
          <Chip label={action.label} onPress={action.onPress} />
        </View>
      ) : null}
    </View>
  );
}

// ─── Stiller ────────────────────────────────────────────────

/** Pacer'ın metni için Markdown stilleri (satırlar ve onay kartı aynı görünür). */
export function markdownStyles(t: Theme) {
  const text = { ...t.type.body, color: t.colors.text.primary };
  return StyleSheet.create({
    body: text,
    paragraph: { marginTop: 0, marginBottom: t.space.sm },
    strong: { fontWeight: "700" },
    em: { fontStyle: "italic" },
    heading1: {
      ...t.type.headline,
      color: t.colors.text.primary,
      marginBottom: t.space.xs,
    },
    heading2: {
      ...t.type.headline,
      color: t.colors.text.primary,
      marginBottom: t.space.xs,
    },
    heading3: {
      ...t.type.headline,
      color: t.colors.text.primary,
      marginBottom: t.space.xs,
    },
    bullet_list: { marginBottom: t.space.sm },
    ordered_list: { marginBottom: t.space.sm },
    list_item: { marginBottom: t.space.xs },
    bullet_list_icon: {
      color: t.colors.text.secondary,
      marginLeft: 0,
      marginRight: t.space.sm,
    },
    ordered_list_icon: {
      color: t.colors.text.secondary,
      marginLeft: 0,
      marginRight: t.space.sm,
    },
    code_inline: {
      backgroundColor: t.colors.surfaceVariant,
      color: t.colors.text.primary,
      borderRadius: t.radius.sm / 2,
    },
    link: { color: t.colors.text.primary, textDecorationLine: "underline" },
    hr: { backgroundColor: t.colors.border, marginVertical: t.space.sm },
  });
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    block: { gap: t.space.md },
    userRow: { alignItems: "flex-end", paddingLeft: t.space.xxxl },
    userBubble: {
      backgroundColor: t.colors.surfaceVariant,
      borderRadius: t.radius.lg + t.space.xxs,
      borderBottomRightRadius: t.space.xs,
      paddingHorizontal: t.space.md + t.space.xxs,
      paddingVertical: t.space.sm + t.space.xxs,
      maxWidth: "100%",
    },
    // Liste satır arası lg; aynı konuşmacının devamında sm kalsın
    continued: { marginTop: t.space.sm - t.space.lg },
    markSpace: { width: PACER_AVATAR_SIZE },
    pacerRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: t.space.md,
    },
    // Disk 28, ilk satır 22: ilk satır diskin ortasına otursun
    pacerPlain: {
      flex: 1,
      paddingTop: (PACER_AVATAR_SIZE - t.type.body.lineHeight) / 2,
    },
    // Markdown'ın son paragraf boşluğu satırın altına taşmasın
    pacerText: {
      flex: 1,
      paddingTop: (PACER_AVATAR_SIZE - t.type.body.lineHeight) / 2,
      marginBottom: -t.space.sm,
    },
    chips: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: t.space.sm,
      paddingLeft: PACER_INDENT,
    },
    spinnerSlot: {
      width: PACER_AVATAR_SIZE,
      height: PACER_AVATAR_SIZE,
      alignItems: "center",
      justifyContent: "center",
    },
    working: {
      flexDirection: "row",
      alignItems: "center",
      gap: t.space.md,
      paddingLeft: PACER_INDENT,
      minHeight: t.layout.minTouch,
    },
    workingText: { flex: 1 },
    notice: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: t.space.sm,
      paddingLeft: PACER_INDENT,
    },
    noticeText: { flex: 1 },
  });
