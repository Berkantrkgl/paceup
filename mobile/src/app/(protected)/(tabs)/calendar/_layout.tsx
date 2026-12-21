import { useTheme } from "@/theme/ThemeContext";
import { Stack } from "expo-router";

import { TabSafeArea } from "@/components/ui/TabSafeArea";
import React from "react";

const CalendarLayout = () => {
  const { colors, theme } = useTheme();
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
          name="workout-detail"
          options={{
            headerShown: false,
            // İçeriği kadar yükselen sheet; uzun içerik ve büyük yazıda tam boya çekilip kayar
            presentation: "formSheet",
            sheetAllowedDetents: [0.75, 1],
            sheetGrabberVisible: true,
            sheetCornerRadius: theme.radius.xl,
            contentStyle: { backgroundColor: colors.background },
          }}
        />
      </Stack>
    </TabSafeArea>
  );
};

export default CalendarLayout;
