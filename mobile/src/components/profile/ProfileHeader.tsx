// Profil'in başı: fotoğraf (köşede kamera rozeti), ad, e-posta, seri ve üyelik hapları.

import { SymbolView } from "expo-symbols";
import React from "react";
import { Image, Pressable, StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";

import { AppText } from "@/components/ui/AppText";
import { PaceSpinner } from "@/components/ui/PaceSpinner";
import { Pill, StreakPill } from "@/components/ui/Pill";
import { useTheme } from "@/theme/ThemeContext";
import { opacity, type Theme } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/useThemedStyles";

const BADGE = 26;

export function ProfileHeader({
  name,
  email,
  imageUri,
  streak,
  premium,
  uploading,
  onPickPhoto,
}: {
  name: string;
  email?: string;
  imageUri?: string | null;
  streak: number;
  premium: boolean;
  uploading: boolean;
  onPickPhoto: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const initial = name.trim()[0]?.toLocaleUpperCase() ?? "";

  return (
    <View style={styles.header}>
      <Pressable
        onPress={onPickPhoto}
        disabled={uploading}
        accessibilityRole="button"
        accessibilityLabel={t("profile.photo")}
        accessibilityHint={t(
          imageUri ? "profile.photoHint" : "profile.photoHintPick",
        )}
        accessibilityState={{ busy: uploading }}
        style={({ pressed }) => pressed && styles.pressed}
      >
        <View style={styles.avatar}>
          {imageUri ? (
            <Image source={{ uri: imageUri }} style={styles.image} />
          ) : (
            <AppText
              variant="title1"
              color={colors.text.secondary}
              style={styles.initial}
              maxFontSizeMultiplier={1}
            >
              {initial}
            </AppText>
          )}
          {uploading ? (
            <View style={styles.uploading}>
              <PaceSpinner size="small" color={colors.text.primary} />
            </View>
          ) : null}
        </View>
        <View style={styles.badge}>
          <SymbolView
            name="camera.fill"
            size={12}
            tintColor={colors.text.primary}
          />
        </View>
      </Pressable>

      <View style={styles.info}>
        <AppText
          variant="title2"
          style={styles.name}
          accessibilityRole="header"
        >
          {name}
        </AppText>
        {email ? (
          <AppText variant="subhead" color={colors.text.secondary}>
            {email}
          </AppText>
        ) : null}
        <View style={styles.pills}>
          {streak > 0 ? <StreakPill count={streak} /> : null}
          {premium ? (
            <Pill symbol="star.fill" label={t("profile.planPremium")} />
          ) : (
            <Pill muted label={t("profile.planFree")} />
          )}
        </View>
      </View>
    </View>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    header: {
      flexDirection: "row",
      alignItems: "center",
      gap: t.space.lg,
    },
    pressed: { opacity: opacity.muted },
    avatar: {
      width: t.layout.avatar,
      height: t.layout.avatar,
      borderRadius: t.layout.avatar / 2,
      backgroundColor: t.colors.surfaceVariant,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: t.colors.borderStrong,
      alignItems: "center",
      justifyContent: "center",
      overflow: "hidden",
    },
    image: { width: t.layout.avatar, height: t.layout.avatar },
    initial: { fontWeight: "700" },
    uploading: {
      ...StyleSheet.absoluteFillObject,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: t.colors.overlay,
    },
    // Köşe rozeti: zemin renginde 1.5pt halka, fotoğraftan ayrılsın
    badge: {
      position: "absolute",
      right: -t.space.xxs,
      bottom: -t.space.xxs,
      width: BADGE,
      height: BADGE,
      borderRadius: BADGE / 2,
      backgroundColor: t.colors.surfaceVariant,
      borderWidth: 1.5,
      borderColor: t.colors.background,
      alignItems: "center",
      justifyContent: "center",
    },
    info: { flex: 1, gap: t.space.xxs },
    name: { fontWeight: "700" },
    pills: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: t.space.sm,
      marginTop: t.space.sm,
    },
  });
