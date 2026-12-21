import React from "react";
import { StyleSheet, View } from "react-native";

import { PaceSpinner } from "@/components/ui/PaceSpinner";
import { useTheme } from "@/theme/ThemeContext";

/**
 * Ekran yüklenirken gösterilen tek standart: ekranın tam ortasında açılıştakiyle aynı boy ve renkte
 * turuncu tavşan; başka bir şey yok.
 * Her sekme ve sheet ilk yüklemede bunu döndürür. Buton ve satır içi göstergeler PaceSpinner small kalır.
 */
export function ScreenLoader() {
  const { colors } = useTheme();
  return (
    <View style={[styles.wrap, { backgroundColor: colors.background }]}>
      <PaceSpinner size="screen" color={colors.accent} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, alignItems: "center", justifyContent: "center" },
});
