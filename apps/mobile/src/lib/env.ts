import Constants from 'expo-constants';

export type AppEnv = 'local' | 'staging' | 'production';

type Extra = {
  appEnv?: AppEnv;
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  sentryDsn?: string;
  siteUrl?: string;
  /** 소개·공유 착지 사이트 (apps/web). OG `/e` `/i` `/m` (02_IA §8) */
  webUrl?: string;
  release?: string;
};

/** 마케팅 사이트 기본값 — `apps/web` `NEXT_PUBLIC_SITE_URL`과 같음 */
const DEFAULT_WEB_SITE_URL = 'https://clubuptree.app';

function extra(): Extra {
  return (Constants.expoConfig?.extra ?? {}) as Extra;
}

export function getAppEnv(): AppEnv {
  return extra().appEnv ?? 'local';
}

export function getSupabaseConfig() {
  const { supabaseUrl, supabaseAnonKey } = extra();
  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error('Supabase URL/anon key가 없어요. .env를 확인하세요');
  }
  return { url: supabaseUrl, anonKey: supabaseAnonKey };
}

export function getSentryDsn(): string | undefined {
  return extra().sentryDsn || undefined;
}

export function getReleaseTag(): string {
  return extra().release ?? `clubuptree@${Constants.expoConfig?.version ?? '0.0.0'}`;
}

/** Auth redirect / 웹앱(PWA) base. Prefer EXPO_PUBLIC_SITE_URL; on web fall back to window.location.origin. */
export function getSiteUrl(): string {
  const configured =
    process.env.EXPO_PUBLIC_SITE_URL?.trim() ||
    extra().siteUrl?.trim() ||
    process.env.EXPO_PUBLIC_APP_ORIGIN?.trim() ||
    '';
  if (configured) return configured.replace(/\/$/, '');
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }
  return 'http://localhost:8081';
}

/**
 * 소개·공유 착지 사이트 (apps/web). 카톡 OG는 여기 `/e/{id}` 등에 붙는다 (FR-A12, T-026, WEB-03).
 * EXPO_PUBLIC_WEB_URL → extra.webUrl → NEXT_PUBLIC_SITE_URL → 기본 clubuptree.app
 */
export function getWebSiteUrl(): string {
  const configured =
    process.env.EXPO_PUBLIC_WEB_URL?.trim() ||
    extra().webUrl?.trim() ||
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    '';
  if (configured) return configured.replace(/\/$/, '');
  return DEFAULT_WEB_SITE_URL;
}
