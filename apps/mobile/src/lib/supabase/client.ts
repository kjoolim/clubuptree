import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import { KAKAO_CALLBACK_PATH } from '../auth/redirect';
import { getSupabaseConfig } from '../env';

let client: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient {
  if (client) return client;
  const { url, anonKey } = getSupabaseConfig();
  client = createClient(url, anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      // 카카오 콜백의 ?code=·?error=는 카카오 값이라 supabase-js가 처리하면 안 된다
      detectSessionInUrl: (url, params) =>
        url.pathname !== KAKAO_CALLBACK_PATH &&
        Boolean(params.access_token || params.error || params.error_description || params.error_code),
      flowType: 'pkce',
    },
  });
  return client;
}

/** 테스트에서 클라이언트를 교체할 때 사용 */
export function __setSupabaseForTest(next: SupabaseClient | null) {
  client = next;
}
