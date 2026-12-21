// Önceki bir sohbet, salt okunur: Pacer'ın satırları ve kullanıcının balonları sohbetteki
// gibi. Sohbette kurulan plan varsa detayına götüren bir satır; sonda sohbeti silme.

import { useLocalSearchParams, useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import React, { useCallback, useContext, useEffect, useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";

import { PacerLine, UserBubble } from "@/components/chat/ChatRows";
import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { PaceSpinner } from "@/components/ui/PaceSpinner";
import { intlLocale } from "@/i18n";
import {
  deleteConversation,
  fetchConversation,
  type ConversationDetail,
} from "@/lib/conversations";
import { useTheme } from "@/theme/ThemeContext";
import { opacity, type Theme } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/useThemedStyles";
import { AuthContext } from "@/utils/authContext";

export default function ConversationScreen() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { getValidToken } = useContext(AuthContext);
  const { colors, theme } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [conv, setConv] = useState<ConversationDetail | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");

  const load = useCallback(async () => {
    setState("loading");
    try {
      const token = await getValidToken();
      if (!token || !id) throw new Error("token");
      setConv(await fetchConversation(token, id));
      setState("ready");
    } catch {
      setState("error");
    }
  }, [getValidToken, id]);

  useEffect(() => {
    load();
  }, [load]);

  const remove = () =>
    Alert.alert(t("plans.chatDeleteTitle"), t("plans.chatDeleteBody"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("plans.chatDelete"),
        style: "destructive",
        onPress: async () => {
          try {
            const token = await getValidToken();
            if (!token || !id) return;
            await deleteConversation(token, id);
            router.back();
          } catch {
            Alert.alert(t("plans.chatLoadError"));
          }
        },
      },
    ]);

  if (state !== "ready" || !conv) {
    return (
      <View style={[styles.screen, styles.center]}>
        {state === "loading" ? (
          <PaceSpinner size="large" color={colors.text.secondary} />
        ) : (
          <View style={styles.errorBlock}>
            <AppText variant="subhead" color={colors.text.secondary}>
              {t("plans.chatLoadError")}
            </AppText>
            <Chip label={t("common.retry")} onPress={load} />
          </View>
        )}
      </View>
    );
  }

  const date = new Date(conv.last_message_at).toLocaleDateString(intlLocale(), {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  const continueChat = () =>
    router.navigate({
      pathname: "/(protected)/(tabs)/plans",
      params: { resume: conv.id },
    });

  return (
    <View style={styles.screen}>
      <ScrollView
        style={styles.screen}
        contentContainerStyle={[
          styles.content,
          // Sabit alt düğmenin altında kalmasın
          { paddingBottom: insets.bottom + theme.layout.minTouch * 3 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.head}>
          <AppText
            variant="title2"
            style={styles.title}
            accessibilityRole="header"
          >
            {conv.title || t("plans.chatUntitled")}
          </AppText>
          <AppText variant="subhead" color={colors.text.secondary}>
            {date}
          </AppText>
        </View>

        {conv.messages.map((m, i) =>
          m.role === "coach" ? (
            <PacerLine
              key={m.id}
              text={m.text}
              continued={i > 0 && conv.messages[i - 1].role === "coach"}
            />
          ) : (
            <UserBubble key={m.id} text={m.text} />
          ),
        )}

        {conv.program_id ? (
          <Pressable
            onPress={() =>
              router.push({
                pathname: "/(protected)/(tabs)/plans/plan_details",
                params: { planId: conv.program_id! },
              })
            }
            accessibilityRole="button"
            style={({ pressed }) => [styles.planRow, pressed && styles.pressed]}
          >
            <SymbolView
              name="calendar"
              size={20}
              tintColor={colors.text.primary}
            />
            <AppText variant="body" style={styles.grow}>
              {t("plans.chatPlanLink")}
            </AppText>
            <SymbolView
              name="chevron.right"
              size={14}
              weight="semibold"
              tintColor={colors.text.secondary}
            />
          </Pressable>
        ) : null}

        <Pressable
          onPress={remove}
          accessibilityRole="button"
          style={({ pressed }) => [styles.delete, pressed && styles.dim]}
        >
          <SymbolView name="trash" size={14} tintColor={colors.danger} />
          <AppText variant="subhead" color={colors.danger}>
            {t("plans.chatDelete")}
          </AppText>
        </Pressable>
      </ScrollView>

      {/* Sayfanın tek aksiyonu: kaldığın yerden devam */}
      <View
        style={[
          styles.footer,
          { paddingBottom: insets.bottom + theme.space.md },
        ]}
      >
        <Button
          label={t("plans.chatContinue")}
          icon="arrow.uturn.forward"
          onPress={continueChat}
        />
      </View>
    </View>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: t.colors.background },
    center: { alignItems: "center", justifyContent: "center" },
    errorBlock: { alignItems: "center", gap: t.space.md },
    content: {
      paddingHorizontal: t.layout.screenPadding,
      paddingTop: t.space.sm,
      gap: t.space.lg,
    },
    head: { gap: t.space.xxs },
    title: { fontWeight: "700" },
    planRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: t.space.md,
      minHeight: t.layout.minTouch + t.space.md,
      paddingHorizontal: t.space.lg,
      borderRadius: t.radius.lg,
      backgroundColor: t.colors.surface,
    },
    pressed: { backgroundColor: t.colors.surfaceVariant },
    grow: { flex: 1 },
    delete: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: t.space.sm,
      minHeight: t.layout.minTouch,
    },
    dim: { opacity: opacity.muted },
    footer: {
      position: "absolute",
      left: 0,
      right: 0,
      bottom: 0,
      paddingHorizontal: t.layout.screenPadding,
      paddingTop: t.space.md,
      backgroundColor: t.colors.background,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: t.colors.border,
    },
  });
