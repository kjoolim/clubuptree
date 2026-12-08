import Constants from 'expo-constants';

export type AppEnv = 'local' | 'staging' | 'production';

type Extra = {
  appEnv?: AppEnv;
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  sentryDsn?: string;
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
