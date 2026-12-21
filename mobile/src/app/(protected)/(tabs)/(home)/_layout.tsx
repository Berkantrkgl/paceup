import { useTheme } from "@/theme/ThemeContext";
import { Stack } from "expo-router";

import { TabSafeArea } from "@/components/ui/TabSafeArea";
import React from "react";

const HomeLayout = () => {
  const { colors } = useTheme();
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
            title: "İstatistikler",
            headerBackTitle: "Geri",
          }}
        />
      </Stack>
    </TabSafeArea>
  );
};

export default HomeLayout;
