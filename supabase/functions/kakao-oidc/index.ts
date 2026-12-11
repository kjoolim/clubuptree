// T-010 Edge: kakao-oidc (로그인 전 호출이라 verify_jwt=false, config.jsonc)
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

import { createHandler, readConfig } from './handler.ts';

const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

Deno.serve(
  createHandler({
    config: () => readConfig((key) => Deno.env.get(key)),
    fetch: (input, init) => fetch(input, init),
    getCaller: async (authorization) => {
      if (!authorization) return null;
      const client = createClient(supabaseUrl, anonKey, {
        global: { headers: { Authorization: authorization } },
      });
      const { data, error } = await client.auth.getUser();
      return error || !data.user ? null : data.user.id;
    },
    checkEmail: async ({ sub, email, verified, caller }) => {
      const admin = createClient(supabaseUrl, serviceKey);
      const { data, error } = await admin.rpc('kakao_exchange_check', {
        p_sub: sub,
        p_email: email,
        p_verified: verified,
        p_caller: caller,
      });
      if (error) throw error;
      const result = (data ?? {}) as { conflict?: boolean; providers?: string[] };
      return { conflict: result.conflict === true, providers: result.providers ?? [] };
    },
  }),
);
