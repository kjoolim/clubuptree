/** 공개 사이트·웹앱 URL (T-080 / 03 §14·§15.1) */
export const siteConfig = {
  name: "ClubUpTree",
  defaultLocale: "ko" as const,
  locales: ["ko", "en"] as const,
  /** 소개 사이트 공개 URL (도메인 확정 전 Vercel 프로젝트 URL로 대체) */
  siteUrl: (process.env.NEXT_PUBLIC_SITE_URL ?? "https://clubuptree.app").replace(/\/$/, ""),
  /** 웹앱(PWA) 공개 URL */
  appUrl: (
    process.env.NEXT_PUBLIC_APP_URL ??
    process.env.EXPO_PUBLIC_SITE_URL ??
    "https://app.clubuptree.app"
  ).replace(/\/$/, ""),
  supportEmail: process.env.NEXT_PUBLIC_SUPPORT_EMAIL ?? "support@clubuptree.app",
  /** 약관·개인정보 버전 (FR-W07) */
  policyVersion: "0.1",
  policyEffectiveDate: "2026-12-01",
};

export type Locale = (typeof siteConfig.locales)[number];

export function isLocale(value: string): value is Locale {
  return (siteConfig.locales as readonly string[]).includes(value);
}

/** 경로에 locale prefix를 붙인다. ko는 접두사 없음. */
export function localePath(locale: Locale, path = "/"): string {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  if (locale === "ko") return normalized === "" ? "/" : normalized;
  if (normalized === "/") return "/en";
  return `/en${normalized}`;
}

export function appLoginUrl(intent?: "create-club" | "join"): string {
  const url = new URL("/login", `${siteConfig.appUrl}/`);
  if (intent) url.searchParams.set("intent", intent);
  return url.toString();
}

export function appInviteUrl(code: string): string {
  const trimmed = code.trim().toUpperCase();
  return new URL(`/invite/${encodeURIComponent(trimmed)}`, `${siteConfig.appUrl}/`).toString();
}

export function appEventUrl(eventId: string): string {
  return new URL(`/event/${encodeURIComponent(eventId)}`, `${siteConfig.appUrl}/`).toString();
}

export function appMatchUrl(matchId: string): string {
  return new URL(`/match/${encodeURIComponent(matchId)}`, `${siteConfig.appUrl}/`).toString();
}

export function appBylawUrl(clubId: string, article?: string | null): string {
  const url = new URL("/bylaws", `${siteConfig.appUrl}/`);
  url.searchParams.set("club", clubId);
  if (article) url.hash = encodeURIComponent(article);
  return url.toString();
}

export function siteInvitePath(code: string, locale: Locale = "ko"): string {
  return localePath(locale, `/i/${encodeURIComponent(code.trim().toUpperCase())}`);
}

/** 일정 공유 착지 경로 (WEB-03 / T-026). 앱은 이 URL을 카톡에 넣는다. */
export function siteEventPath(eventId: string, locale: Locale = "ko"): string {
  return localePath(locale, `/e/${encodeURIComponent(eventId)}`);
}
