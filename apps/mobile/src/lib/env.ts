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
 * 소개·공유 착지 사이트 (apps/web). 설정됐을 때만 `/e` `/i` OG 착지를 쓴다 (FR-A12, T-026).
 * 미설정이면 null — 공유는 웹앱 `getSiteUrl()` 경로로 떨어진다.
 * 도메인을 사기 전에는 `EXPO_PUBLIC_WEB_URL`에 Vercel 사이트 URL을 넣는다 (03 §15.1).
 */
export function getWebSiteUrl(): string | null {
  const configured =
    process.env.EXPO_PUBLIC_WEB_URL?.trim() || extra().webUrl?.trim() || '';
  if (!configured) return null;
  return configured.replace(/\/$/, '');
}
