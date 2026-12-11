import type { Locale } from "./site";
import en from "../locales/en.json";
import ko from "../locales/ko.json";

const catalogs = { ko, en } as const;

export type Messages = typeof ko;

export function getMessages(locale: Locale): Messages {
  return catalogs[locale] ?? catalogs.ko;
}

/** 점 경로 키로 문자열을 꺼낸다. 없으면 키를 그대로 반환. */
export function t(
  messages: Messages,
  key: string,
  vars?: Record<string, string | number>,
): string {
  const parts = key.split(".");
  let cur: unknown = messages;
  for (const part of parts) {
    if (!cur || typeof cur !== "object" || !(part in cur)) return key;
    cur = (cur as Record<string, unknown>)[part];
  }
  if (typeof cur !== "string") return key;
  if (!vars) return cur;
  return cur.replace(/\{\{(\w+)\}\}/g, (_, name: string) =>
    vars[name] === undefined ? `{{${name}}}` : String(vars[name]),
  );
}
