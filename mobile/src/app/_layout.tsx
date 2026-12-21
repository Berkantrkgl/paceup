// i18n en başta: ilk render'dan önce dil hazır olsun
import "@/i18n";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { ThemeProvider, useTheme } from "@/theme/ThemeContext";
import { AuthContext, AuthProvider } from "@/utils/authContext";
import { setupNotificationResponseListener } from "@/utils/notifications";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import * as SystemUI from "expo-system-ui";
import "fast-text-encoding";
import React, { useContext, useEffect } from "react";
import { Platform, View } from "react-native";
import { PaceSpinner } from "@/components/ui/PaceSpinner";

// Navigasyon Mantığını İçeren Alt Bileşen
function RootLayoutNav() {
  const { isReady, isLoggedIn } = useContext(AuthContext);
  const { colors } = useTheme();

  useEffect(() => {
    if (!isReady) return;
    const cleanup = setupNotificationResponseListener(isLoggedIn);
    return cleanup;
  }, [isReady, isLoggedIn]);

  // 1. Uygulama "Hazır" olana kadar (Token kontrolü bitene kadar) SADECE Loading göster.
  // Bu sayede kullanıcı asla anlık olarak Home veya Login ekranını yanlışlıkla görmez.
  if (!isReady) {
    return (
      <View
        style={{
          flex: 1,
          justifyContent: "center",
          alignItems: "center",
          backgroundColor: colors.background,
        }}
      >
        {/* Native splash ile aynı boy ve yer (app.config.js → imageWidth 120):
            tavşan duran logodan zıplayan spinner'a kesintisiz geçer. */}
        <PaceSpinner size="screen" color={colors.accent} />
      </View>
    );
  }

  // 2. Hazır olduğunda Stack'i render et.
  // AuthContext içindeki useEffect zaten doğru sayfaya yönlendirmeyi yapacak.
  return (
    <Stack screenOptions={{ headerShown: false, animation: "none" }}>
      <Stack.Screen name="(protected)" />
      <Stack.Screen name="onboarding" />
      <Stack.Screen name="login" />
      <Stack.Screen
        name="register"
        options={{
          animation: "slide_from_right",
          animationDuration: 250,
        }}
      />
    </Stack>
  );
}

// StatusBar + Android navigation bar'ı temaya bağlar.
// ThemeProvider'ın içinde yaşamalı çünkü useTheme()'e ihtiyaç duyar.
function ThemedShell() {
  const { isDark, colors } = useTheme();

  useEffect(() => {
    // Android nav bar + root view backgroundColor — iOS'ta no-op.
    SystemUI.setBackgroundColorAsync(colors.background).catch(() => {});
  }, [colors.background]);

  return (
    <>
      <StatusBar
        style={isDark ? "light" : "dark"}
        translucent={false}
        backgroundColor={
          Platform.OS === "android" ? colors.background : undefined
        }
      />
      <RootLayoutNav />
    </>
  );
}

// Ana Layout Bileşeni
export default function RootLayout() {
  return (
    // Klavyenin anlık konumu (sohbette mesaj kutusu klavyeyle birlikte iner)
    <GestureHandlerRootView style={{ flex: 1 }}>
      <KeyboardProvider>
        <ThemeProvider>
          <AuthProvider>
            <ThemedShell />
          </AuthProvider>
        </ThemeProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  );
}
