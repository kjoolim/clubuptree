import Constants from 'expo-constants';

export type AppEnv = 'local' | 'staging' | 'production';

type Extra = {
  appEnv?: AppEnv;
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  sentryDsn?: string;
  siteUrl?: string;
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

/** Auth redirect / share base URL. Prefer EXPO_PUBLIC_SITE_URL; on web fall back to window.location.origin. */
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
