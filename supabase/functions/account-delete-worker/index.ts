import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

import { checkWorkerAuth } from './auth.ts';
import { createHandler } from './handler.ts';

Deno.serve(async (req) => {
  const auth = checkWorkerAuth(
    req.headers.get('Authorization'),
    Deno.env.get('ACCOUNT_DELETE_WORKER_SECRET'),
  );
  if (!auth.ok) {
    return new Response(JSON.stringify({ error: auth.error }), {
      status: auth.status,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceKey) {
    return new Response(JSON.stringify({ error: 'SERVER_MISCONFIGURED' }), { status: 500 });
  }

  const admin = createClient(supabaseUrl, serviceKey);

  const handler = createHandler({
    listDue: async (nowIso) => {
      const { data, error } = await admin.rpc('list_due_account_deletions', {
        p_now: nowIso,
      });
      if (error) throw error;
      return (data ?? []) as { user_id: string; scheduled_at: string; attempt_count: number }[];
    },
    finalize: async (userId, nowIso) => {
      const { error } = await admin.rpc('finalize_account_deletion', {
        p_user: userId,
        p_now: nowIso,
      });
      if (error) throw error;
    },
    deleteAuthUser: async (userId) => {
      const { error } = await admin.auth.admin.deleteUser(userId);
      if (error) throw error;
    },
    markCompleted: async (userId, nowIso, errMsg) => {
      const { error } = await admin.rpc('mark_account_deletion_completed', {
        p_user: userId,
        p_now: nowIso,
        p_error: errMsg,
      });
      if (error) throw error;
    },
  });

  return handler(req);
});
