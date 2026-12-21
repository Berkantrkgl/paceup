// Sekme çubuğu: iOS'un kendi sekme çubuğu (iOS 26'da Liquid Glass), SF Symbols ve Pacer'ın tavşanı.
// Seçili sekme marka turuncusu: sahibin kararı, One Orange kuralının bilinçli istisnası
// (sekme seçimi uygulamanın kimliği; ekranların içinde turuncu yine yalnızca aksiyon).
// İçerik çubuğun altından akar; ekranlar alt boşluğu sekmenin kendi güvenli alanından alır
// (her sekme yığını TabSafeArea ile sarılı).

import { Icon, Label, NativeTabs } from "expo-router/unstable-native-tabs";
import React from "react";
import { useTranslation } from "react-i18next";

import { useTheme } from "@/theme/ThemeContext";

export default function TabLayout() {
  const { colors } = useTheme();
  const { t } = useTranslation();

  return (
    <NativeTabs
      tintColor={colors.accent}
      // Sohbette mesaj kutusu çubuğun üstünde durur: çubuk kaydırınca küçülmez (sahibin kararı)
      minimizeBehavior="never"
    >
      <NativeTabs.Trigger name="(home)">
        <Label>{t("tabs.home")}</Label>
        <Icon sf={{ default: "house", selected: "house.fill" }} />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="calendar">
        <Label>{t("tabs.calendar")}</Label>
        <Icon sf="calendar" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="plans">
        <Label>{t("tabs.plans")}</Label>
        {/* Logodaki tavşan (küçük boy kesimi), şablon olarak boyanır: SF Symbol gibi davranır */}
        <Icon src={require("@/assets/images/tabs/pacer.png")} />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="profile">
        <Label>{t("tabs.profile")}</Label>
        <Icon
          sf={{
            default: "person.crop.circle",
            selected: "person.crop.circle.fill",
          }}
        />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
