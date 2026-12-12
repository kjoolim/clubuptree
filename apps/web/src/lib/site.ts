/** 공개 사이트·웹앱 URL (T-080 / 03 §14·§15.1). 미소유 도메인 하드코딩 금지 (T-026). */

function trimUrl(raw: string): string {
  return raw.replace(/\/$/, "");
}

function withHttps(hostOrUrl: string): string {
  if (/^https?:\/\//i.test(hostOrUrl)) return trimUrl(hostOrUrl);
  return trimUrl(`https://${hostOrUrl}`);
}

type Warn = (message: string) => void;

/**
 * 소개 사이트 공개 URL.
 * `NEXT_PUBLIC_SITE_URL` 필수에 가깝다. 비면 빌드 경고 + Vercel 배포 URL, 그것도 없으면 localhost.
 */
export function resolveSiteUrl(
  env: NodeJS.ProcessEnv = process.env,
  warn: Warn = console.warn,
): string {
  const configured = env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configured) return trimUrl(configured);

  const vercel =
    env.VERCEL_PROJECT_PRODUCTION_URL?.trim() ||
    env.NEXT_PUBLIC_VERCEL_URL?.trim() ||
    env.VERCEL_URL?.trim() ||
    "";
  if (vercel) {
    const url = withHttps(vercel);
    warn(
      `[clubuptree-web] NEXT_PUBLIC_SITE_URL이 비어 있어요. Vercel 배포 URL을 씁니다: ${url} (도메인은 구매 후 설정, 03 §15.1)`,
    );
    return url;
  }

  warn(
    "[clubuptree-web] NEXT_PUBLIC_SITE_URL이 비어 있고 Vercel URL도 없어요. http://localhost:3000 을 씁니다.",
  );
  return "http://localhost:3000";
}

/** 웹앱(PWA) 공개 URL. 비면 경고 + localhost:8081 */
export function resolveAppUrl(
  env: NodeJS.ProcessEnv = process.env,
  warn: Warn = console.warn,
): string {
  const configured =
    env.NEXT_PUBLIC_APP_URL?.trim() || env.EXPO_PUBLIC_SITE_URL?.trim() || "";
  if (configured) return trimUrl(configured);

  warn(
    "[clubuptree-web] NEXT_PUBLIC_APP_URL이 비어 있어요. http://localhost:8081 을 씁니다.",
  );
  return "http://localhost:8081";
}

export const siteConfig = {
  name: "ClubUpTree",
  defaultLocale: "ko" as const,
  locales: ["ko", "en"] as const,
  /** 소개 사이트 공개 URL (도메인 구매 전: Vercel URL / NEXT_PUBLIC_SITE_URL) */
  siteUrl: resolveSiteUrl(),
  /** 웹앱(PWA) 공개 URL */
  appUrl: resolveAppUrl(),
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
