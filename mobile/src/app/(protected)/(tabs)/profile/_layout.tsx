import { useTheme } from "@/theme/ThemeContext";
import { Stack } from "expo-router";

import { TabSafeArea } from "@/components/ui/TabSafeArea";
import React from "react";

const ProfileLayout = () => {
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
      </Stack>
    </TabSafeArea>
  );
};

export default ProfileLayout;
