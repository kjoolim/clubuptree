import * as Localization from "expo-localization";
import i18n from "i18next";
import { initReactI18next } from "react-i18next";

import enCommon from "../../locales/en/common.json";
import koCommon from "../../locales/ko/common.json";

export const defaultNS = "common";
export const resources = {
  ko: { common: koCommon },
  en: { common: enCommon },
} as const;

const deviceLang = Localization.getLocales()[0]?.languageCode;
const initialLng = deviceLang === "en" ? "en" : "ko";

if (!i18n.isInitialized) {
  void i18n.use(initReactI18next).init({
    resources,
    lng: initialLng,
    fallbackLng: "ko",
    defaultNS,
    ns: [defaultNS],
    interpolation: { escapeValue: false },
    returnNull: false,
  });
}

export { i18n };

/** 간단 호출용 — 화면에서는 useTranslation도 사용 가능 */
export function t(key: string, options?: Record<string, unknown>): string {
  return options ? i18n.t(key, options) : i18n.t(key);
}

export async function setLocale(locale: "ko" | "en") {
  await i18n.changeLanguage(locale);
}

export function getLocale(): "ko" | "en" {
  return (i18n.language?.startsWith("en") ? "en" : "ko") as "ko" | "en";
}
