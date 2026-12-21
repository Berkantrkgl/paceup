import { useTheme } from "@/theme/ThemeContext";
import { Stack } from "expo-router";

import { TabSafeArea } from "@/components/ui/TabSafeArea";
import { useTranslation } from "react-i18next";
import React from "react";

const PlansLayout = () => {
  const { colors } = useTheme();
  const { t } = useTranslation();
  return (
    <TabSafeArea>
      <Stack
        screenOptions={{
          headerStyle: {
            backgroundColor: colors.background,
          },
          headerTintColor: colors.text.primary,
          headerTitleStyle: {
            color: colors.text.primary,
            fontSize: 20,
            fontWeight: "600",
          },
          headerShadowVisible: false,
        }}
      >
        <Stack.Screen
          name="index"
          options={{
            headerShown: false,
          }}
        />

        <Stack.Screen
          name="plan_details"
          options={{
            // Başlık içerikte (Title 1); çubukta yalnızca geri
            title: "",
            headerBackTitle: t("plans.title"),
            headerTintColor: colors.accent,
          }}
        />

        <Stack.Screen
          name="conversation"
          options={{
            title: "",
            headerBackTitle: t("plans.title"),
            headerTintColor: colors.accent,
          }}
        />

        <Stack.Screen name="chatbot" options={{ headerShown: false }} />
      </Stack>
    </TabSafeArea>
  );
};

export default PlansLayout;
