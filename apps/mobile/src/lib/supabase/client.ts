import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import { getSupabaseConfig } from '../env';

let client: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient {
  if (client) return client;
  const { url, anonKey } = getSupabaseConfig();
  client = createClient(url, anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      flowType: 'pkce',
    },
  });
  return client;
}

/** 테스트에서 클라이언트를 교체할 때 사용 */
export function __setSupabaseForTest(next: SupabaseClient | null) {
  client = next;
}
