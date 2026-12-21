// Antrenman detayı sheet'inin ekran seçenekleri: Takvim ve Ana Sayfa yığınları aynı sheet'i açar.
import type { Theme } from "@/theme/tokens";

export function workoutSheetOptions(theme: Theme) {
  return {
    headerShown: false,
    // Yarım boy açılır, tam boya çekilebilir. iOS 26 yarım boyda sheet'i kenarlardan içeride
    // çizer (sistemin görünümü; tam boy denendi, sahip yarım boyu seçti).
    presentation: "formSheet" as const,
    sheetAllowedDetents: [0.75, 1],
    sheetGrabberVisible: true,
    sheetCornerRadius: theme.radius.xl,
    contentStyle: { backgroundColor: theme.colors.background },
  };
}
