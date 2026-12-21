import React from "react";
import { StyleSheet } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

/**
 * Bir sekmenin yığınını sarar. iOS'un sekme çubuğu içeriğin üstüne çizilir; bu sağlayıcı
 * kendi yerel görünümünün güvenli alanını ölçer, böylece sekme içinde
 * `useSafeAreaInsets().bottom` = sekme çubuğu + ev göstergesi olur. Ekranlar alt boşluğu
 * (liste sonu, mesaj kutusu, sabit düğme) buradan alır.
 */
export function TabSafeArea({ children }: { children: React.ReactNode }) {
  return <SafeAreaProvider style={styles.fill}>{children}</SafeAreaProvider>;
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
