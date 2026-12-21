// Sohbet artık Planlama sekmesinin kendisi. Bu yol eski bağlantılar için kalır
// (yayındaki sürümden gelen bildirimler, prefill'li hazır sorular).
import { Redirect, useLocalSearchParams } from "expo-router";
import React from "react";

export default function ChatbotRedirect() {
  const { prefill } = useLocalSearchParams<{ prefill?: string }>();
  return (
    <Redirect
      href={{
        pathname: "/(protected)/(tabs)/plans",
        params: prefill ? { prefill } : {},
      }}
    />
  );
}
