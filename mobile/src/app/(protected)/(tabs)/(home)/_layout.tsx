import { useTheme } from "@/theme/ThemeContext";
import { Stack } from "expo-router";

import { workoutSheetOptions } from "@/components/calendar/workoutSheetOptions";
import { TabSafeArea } from "@/components/ui/TabSafeArea";
import React from "react";
import { useTranslation } from "react-i18next";

const HomeLayout = () => {
  const { colors, theme } = useTheme();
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
            fontSize: 18,
            fontWeight: "600",
          },
          headerShadowVisible: false,
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        {/* Başlık ekranın içinde (index.tsx). Native büyük başlık bu RN/iOS 26 birleşiminde
          açılmadı (yalnızca küçük başlık göründü); kaydırınca küçülme sonraki bir adımda. */}
        <Stack.Screen name="index" options={{ headerShown: false }} />

        <Stack.Screen
          name="progress"
          options={{
            title: t("stats.title"),
            headerBackTitle: t("questions.back"),
          }}
        />

        {/* Antrenman detayı Ana Sayfa'nın üstünde sheet olarak açılır (Takvim'e geçmez) */}
        <Stack.Screen
          name="workout-detail"
          options={workoutSheetOptions(theme)}
        />
      </Stack>
    </TabSafeArea>
  );
};

export default HomeLayout;
