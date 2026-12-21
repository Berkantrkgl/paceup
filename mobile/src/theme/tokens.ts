// Tasarım token'ları — renk paletleri (dark/light) ve temadan bağımsız ölçekler.
//
// Kullanım: ekranlarda `useThemedStyles((t: Theme) => ({ ... }))` içinde
//   t.colors.*, t.space.*, t.radius.*, t.type.*, t.motion.*, t.layout.*
// Ekranda ham renk ya da tek seferlik sayı yazılmaz.
//
// Her iki palet de aynı shape'e sahiptir. Tema değişiminde yüzeyler, metinler
// ve border'lar flip olur; marka rengi (accent) her iki modda da aynı kalır.

import type { TextStyle } from "react-native";

export type ThemeName = "light" | "dark";

export type WorkoutType = "easy" | "tempo" | "interval" | "long" | "rest";

export type ThemeColors = {
  // Yüzeyler
  background: string; // Ekran arkaplanı
  surface: string; // Kartlar, modaller
  surfaceVariant: string; // Yükseltilmiş kart / input
  overlay: string; // Modal scrim

  // Kenarlıklar
  border: string;
  borderStrong: string;

  // Metin
  text: {
    primary: string;
    secondary: string;
    disabled: string;
    inverse: string; // Accent üstündeki metin
    onTint: string; // Tip rengiyle boyanmış kart üstündeki ikincil metin (AA ≥ 4.5:1)
  };

  // Marka
  accent: string;
  accentMuted: string; // Accent'in soluk arkaplan versiyonu
  secondary: string;

  // Semantik
  success: string;
  warning: string;
  danger: string;
  info: string;

  // Antrenman tipleri — uygulamanın tek palet kaynağı (takvim, ana sayfa, detay, sohbet kartları)
  workout: Record<WorkoutType, string>;

  // Diğer
  shadow: string;
  inactive: string;

  // Sabitler (tema değişiminden etkilenmez — tool/utility için)
  white: string;
  transparent: string;
};

export type Theme = {
  name: ThemeName;
  colors: ThemeColors;
  space: typeof space;
  radius: typeof radius;
  type: typeof type;
  motion: typeof motion;
  layout: typeof layout;
};

// ═════════════════════════════════════════════
//                 DARK TOKENS
// ═════════════════════════════════════════════
// Mevcut "Carbon Dark + Turuncu" paletinin birebir karşılığı.
// Eski COLORS → yeni token eşlemeleri:
//   background → background
//   card       → surface
//   cardVariant→ surfaceVariant
//   cardBorder → border
//   text       → text.primary
//   textDim    → text.secondary
//   accent     → accent
//   secondary  → secondary

export const darkColors: ThemeColors = {
  background: "#0D0D0D",
  surface: "#1A1A1A",
  surfaceVariant: "#242424",
  overlay: "rgba(0, 0, 0, 0.6)",

  border: "#333333",
  borderStrong: "#4A4A4A",

  text: {
    primary: "#F5F5F5",
    secondary: "#888888",
    disabled: "#555555",
    inverse: "#FFFFFF",
    onTint: "rgba(245, 245, 245, 0.72)",
  },

  accent: "#FF4501",
  accentMuted: "rgba(255, 69, 1, 0.15)",
  secondary: "#FA7D09",

  success: "#28C76F",
  warning: "#FFD93D",
  danger: "#FF4D4D",
  info: "#A569BD",

  workout: {
    easy: "#4ECDC4",
    tempo: "#FF5C8A", // marka turuncusundan ayrı: turuncu yalnızca aksiyon demek
    interval: "#FFD93D",
    long: "#A569BD",
    rest: "#B0A89E",
  },

  shadow: "rgba(0, 0, 0, 0.5)",
  inactive: "#555555",

  white: "#FFFFFF",
  transparent: "transparent",
};

// ═════════════════════════════════════════════
//                 LIGHT TOKENS
// ═════════════════════════════════════════════
// Koyu "Carbon" paletinin açık karşılığı: nötr griler (krem / kahve tonu yok).
// Zemin açık gri, kartlar beyaz, yükseltilmiş yüzey (hap, çip, giriş) iki zeminde de
// seçilecek kadar koyu gri; metin neredeyse siyah. Marka turuncusu dark ile aynı.

export const lightColors: ThemeColors = {
  background: "#F2F2F2", // Açık karbon zemin
  surface: "#FFFFFF", // Kart / grup zemini
  surfaceVariant: "#E6E6E6", // Yükseltilmiş yüzey: hap, çip, giriş
  overlay: "rgba(0, 0, 0, 0.4)", // Nötr scrim

  border: "#E0E0E0",
  borderStrong: "#C8C8C8",

  text: {
    primary: "#111111",
    secondary: "#6B6B6B",
    disabled: "#A6A6A6",
    inverse: "#FFFFFF",
    onTint: "rgba(17, 17, 17, 0.72)",
  },

  accent: "#FF4501", // Marka — dark ile aynı
  accentMuted: "rgba(255, 69, 1, 0.12)",
  secondary: "#FA7D09",

  success: "#1FA35B", // Beyaz zeminde kontrast için biraz koyu
  warning: "#D9A800",
  danger: "#E53935",
  info: "#7B4FB3",

  // Açık zeminde kontrast için koyulaştırılmış tonlar
  workout: {
    easy: "#0E9B8F",
    tempo: "#D6336C",
    interval: "#B8860B",
    long: "#7B3F96",
    rest: "#85817B",
  },

  shadow: "rgba(0, 0, 0, 0.08)",
  inactive: "#B3B3B3",

  white: "#FFFFFF",
  transparent: "transparent",
};

// ═════════════════════════════════════════════
//            ÖLÇEKLER (temadan bağımsız)
// ═════════════════════════════════════════════
// Ekranlarda sayı yazılmaz; buradaki adımlardan biri seçilir. Yeni bir değer
// gerekiyorsa önce buraya eklenir.

/** 4 pt tabanlı boşluk ölçeği. */
export const space = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 48,
} as const;

export const radius = {
  sm: 8, // rozet, küçük chip
  md: 12, // input, buton, takvim günü
  lg: 16, // kart, liste grubu
  xl: 24, // sheet üst köşeleri
  pill: 999,
} as const;

/**
 * Yazı ölçeği — iOS metin stilleri (varsayılan "Large" boyutta).
 * React Native fontSize'ı sistem yazı boyutuyla kendisi ölçekler (Dynamic Type);
 * bu yüzden metni taşıyan kutulara sabit yükseklik verilmez.
 * `typeMaxScale`, Text'in `maxFontSizeMultiplier` prop'una verilir: büyük rakamlar
 * ve sekme etiketleri gibi yerden sınırlı metinler sonsuz büyümez.
 */
export const type = {
  display: {
    fontSize: 48,
    lineHeight: 52,
    fontWeight: "800",
    letterSpacing: -1,
    fontVariant: ["tabular-nums"],
  },
  largeTitle: {
    fontSize: 34,
    lineHeight: 41,
    fontWeight: "700",
    letterSpacing: 0.4,
  },
  title1: {
    fontSize: 28,
    lineHeight: 34,
    fontWeight: "700",
    letterSpacing: 0.4,
  },
  title2: {
    fontSize: 22,
    lineHeight: 28,
    fontWeight: "700",
    letterSpacing: -0.3,
  },
  title3: {
    fontSize: 20,
    lineHeight: 25,
    fontWeight: "600",
    letterSpacing: -0.4,
  },
  headline: {
    fontSize: 17,
    lineHeight: 22,
    fontWeight: "600",
    letterSpacing: -0.4,
  },
  body: {
    fontSize: 17,
    lineHeight: 22,
    fontWeight: "400",
    letterSpacing: -0.4,
  },
  callout: {
    fontSize: 16,
    lineHeight: 21,
    fontWeight: "400",
    letterSpacing: -0.3,
  },
  subhead: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "400",
    letterSpacing: -0.2,
  },
  footnote: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "400",
    letterSpacing: -0.1,
  },
  caption1: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "400",
    letterSpacing: 0,
  },
  caption2: {
    fontSize: 11,
    lineHeight: 13,
    fontWeight: "400",
    letterSpacing: 0.1,
  },
} satisfies Record<string, TextStyle>;

export type TypeStyle = keyof typeof type;

/** Yerden sınırlı stiller için `maxFontSizeMultiplier` değerleri. */
export const typeMaxScale: Partial<Record<TypeStyle, number>> = {
  display: 1.3,
  largeTitle: 1.5, // iOS'ta da büyük başlık en büyük boyutlarda sınırlı büyür
  caption2: 1.5,
};

/** Hareket — Reanimated ile kullanılır. Yaylanma/sekme yok; hepsi yumuşak çıkış. */
export const motion = {
  duration: { fast: 150, base: 250, slow: 400 },
  // ease-out-quart
  easing: [0.25, 1, 0.5, 1] as const,
} as const;

export const layout = {
  /** iOS asgari dokunma alanı */
  minTouch: 44,
  /** Ekran kenar boşluğu */
  screenPadding: space.lg,
  /** Gün işareti (hafta şeridi ve takvim ızgarası) */
  dayMark: 26,
  /** Gün kutusunun köşesindeki ✓ / ✕ rozeti */
  dayBadge: 16,
  /** Ana Sayfa'daki gün kartında başlığın yanındaki tip simgesi diski */
  typeDisc: 44,
  /** Haftalık km grafiğinde en uzun çubuk */
  volumeBar: 80,
  /** Satır içi yuvarlak kontrol (ay oku, sheet kapatma) — dokunma alanı hitSlop ile 44'e tamamlanır */
  roundControl: 36,
  /** Sohbetteki plan kartında en uzun hafta çubuğu */
  planBar: 56,
  /** Mesaj kutusunun büyüyebileceği en fazla yükseklik (~5 satır), sonra kayar */
  composerMax: 120,
  /** İnce ilerleme çubuğu (plan ilerlemesi, sohbet hakkı) */
  progressTrack: 6,
  /** Profil fotoğrafı */
  avatar: 72,
} as const;

/**
 * Saydamlık adımları — bir rengin soluk zemini için `withAlpha(renk, opacity.tint)`.
 * Renk dizesine elle hex alfa eklenmez (eski ekranlarda kalan "+ '26'" kalıbının yerine).
 */
export const opacity = {
  /** Tip renginin gün kutusu / rozet zemini */
  tint: 0.15,
  /** Tip etiketi zemini */
  tag: 0.18,
  /** Kart üstündeki renk yıkaması (gradyanın başı) */
  wash: 0.2,
  /** Takvimde koşulmuş günün koyu yıkaması */
  done: 0.4,
  /** Tamamlanan günün soluklaşan kenarı */
  muted: 0.6,
} as const;

/** "#RRGGBB" + 0–1 → "#RRGGBBAA". */
export function withAlpha(hex: string, alpha: number): string {
  const a = Math.round(Math.min(1, Math.max(0, alpha)) * 255)
    .toString(16)
    .padStart(2, "0");
  return `${hex.slice(0, 7)}${a}`;
}

const scales = { space, radius, type, motion, layout };

export const darkTheme: Theme = {
  name: "dark",
  colors: darkColors,
  ...scales,
};

export const lightTheme: Theme = {
  name: "light",
  colors: lightColors,
  ...scales,
};

export const themes = {
  dark: darkTheme,
  light: lightTheme,
} as const;
