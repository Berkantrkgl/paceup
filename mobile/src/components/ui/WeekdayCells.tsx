// Haftanın yedi günü yan yana eşit hücreler: seçili gün Ink'e döner (onay kutusu).
// Pacer'ın "hangi günler" sorusu ve Profil'in koşu günleri aynı hücreleri kullanır.
// index 0 = pazartesi (sunucunun preferred_running_days düzeni).

import React, { useMemo } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { AppText } from "@/components/ui/AppText";
import { intlLocale } from "@/i18n";
import { useTheme } from "@/theme/ThemeContext";
import type { Theme } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/useThemedStyles";

/** Pazartesiden başlayan, yerel dilde kısa ve uzun gün adları. */
export function useDayNames() {
  return useMemo(() => {
    const fmt = (style: "short" | "long") =>
      new Intl.DateTimeFormat(intlLocale(), { weekday: style });
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(2024, 0, 1 + i); // 1 Ocak 2024 bir pazartesi
      return { short: fmt("short").format(d), long: fmt("long").format(d) };
    });
  }, []);
}

export function WeekdayCells({
  selected,
  onToggle,
  tone = "raised",
}: {
  selected: number[];
  onToggle: (index: number) => void;
  /** Zemin: kart içinde "raised", ekran zemininde "surface" */
  tone?: "raised" | "surface";
}) {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const names = useDayNames();
  return (
    <View style={styles.week}>
      {names.map((name, i) => {
        const on = selected.includes(i);
        return (
          <Pressable
            key={i}
            onPress={() => onToggle(i)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on }}
            accessibilityLabel={name.long}
            style={({ pressed }) => [
              styles.day,
              tone === "surface" && styles.daySurface,
              on && styles.dayOn,
              pressed && !on && styles.dayPressed,
            ]}
          >
            <AppText
              variant="footnote"
              color={on ? colors.background : colors.text.secondary}
              style={styles.dayText}
              maxFontSizeMultiplier={1.3}
            >
              {name.short}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    week: { flexDirection: "row", gap: t.space.xs },
    day: {
      flex: 1,
      minHeight: t.layout.minTouch + t.space.sm,
      borderRadius: t.radius.md,
      backgroundColor: t.colors.surfaceVariant,
      alignItems: "center",
      justifyContent: "center",
    },
    daySurface: { backgroundColor: t.colors.surface },
    dayOn: { backgroundColor: t.colors.text.primary },
    dayPressed: { backgroundColor: t.colors.borderStrong },
    dayText: { fontWeight: "700" },
  });
