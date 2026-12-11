// T-010d Edge: account-cleanup (사용자 세션 필요, verify_jwt 기본값)
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

import { createHandler, type CleanupCheck } from './handler.ts';

const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

Deno.serve(
  createHandler({
    getCaller: async (authorization) => {
      if (!authorization) return null;
      const client = createClient(supabaseUrl, anonKey, {
        global: { headers: { Authorization: authorization } },
      });
      const { data, error } = await client.auth.getUser();
      return error || !data.user ? null : data.user.id;
    },
    check: async (userId) => {
      const admin = createClient(supabaseUrl, serviceKey);
      const { data, error } = await admin.rpc('account_cleanup_check', { p_user: userId });
      if (error) throw error;
      return data as CleanupCheck;
    },
    deleteUser: async (userId) => {
      const admin = createClient(supabaseUrl, serviceKey);
      const { error } = await admin.auth.admin.deleteUser(userId);
      if (error) throw error;
    },
  }),
);
