// Uygulama dili — Türkçe ve İngilizce.
//
// Kullanım: const { t } = useTranslation(); t("tabs.home")
// Dil tercihi tema tercihi gibi çalışır: "system" cihaz dilini izler
// (Türkçe değilse İngilizce), "tr"/"en" sabitler; tercih AsyncStorage'da durur.

// Hermes'te Intl.PluralRules yok; i18next tekil/çoğul için ona dayanıyor.
import "intl-pluralrules";

import AsyncStorage from "@react-native-async-storage/async-storage";
import { getLocales } from "expo-localization";
import i18n from "i18next";
import { initReactI18next } from "react-i18next";

import en from "./locales/en";
import tr from "./locales/tr";

export const COACH_NAME = "Pacer";

export type Language = "tr" | "en";
export type LanguagePreference = "system" | Language;

const PREFERENCE_KEY = "language-preference-v1";

export const resources = {
  tr: { translation: tr },
  en: { translation: en },
} as const;

function deviceLanguage(): Language {
  const code = getLocales()[0]?.languageCode;
  return code === "tr" ? "tr" : "en";
}

function resolve(pref: LanguagePreference): Language {
  return pref === "system" ? deviceLanguage() : pref;
}

// Cihaz diliyle senkron başlat: ilk karede metin boş kalmaz. Kayıtlı tercih
// farklıysa hemen ardından o dile geçilir.
i18n.use(initReactI18next).init({
  resources,
  lng: deviceLanguage(),
  fallbackLng: "tr",
  interpolation: {
    escapeValue: false, // React zaten kaçışlıyor
    defaultVariables: { coach: COACH_NAME },
  },
  returnNull: false,
});

let preference: LanguagePreference = "system";

AsyncStorage.getItem(PREFERENCE_KEY)
  .then((stored) => {
    if (stored === "tr" || stored === "en" || stored === "system") {
      preference = stored;
      const lng = resolve(stored);
      if (lng !== i18n.language) i18n.changeLanguage(lng);
    }
  })
  .catch(() => {
    // Okunamazsa cihaz dilinde kal
  });

export function getLanguagePreference(): LanguagePreference {
  return preference;
}

export async function setLanguagePreference(pref: LanguagePreference) {
  preference = pref;
  await i18n.changeLanguage(resolve(pref));
  try {
    await AsyncStorage.setItem(PREFERENCE_KEY, pref);
  } catch {
    // Sessizce yut — dil zaten değişti
  }
}

/** Intl tarih/sayı biçimlendirme için yerel kodu ("tr-TR" / "en-US"). */
export function intlLocale(): string {
  return i18n.language === "tr" ? "tr-TR" : "en-US";
}

export default i18n;
