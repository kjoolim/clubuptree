import en from './en.json';
import ko from './ko.json';

export type Locale = 'ko' | 'en';
export type MessageKey = keyof typeof ko;

const catalogs: Record<Locale, Record<MessageKey, string>> = {
  ko,
  en,
};

let currentLocale: Locale = 'ko';

export function setLocale(locale: Locale) {
  currentLocale = locale;
}

export function getLocale(): Locale {
  return currentLocale;
}

export function t(key: MessageKey): string {
  return catalogs[currentLocale][key] ?? catalogs.ko[key] ?? key;
}
