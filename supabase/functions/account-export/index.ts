import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

import { createHandler } from './handler.ts';

const BUCKET = 'account-exports';
const SIGNED_TTL_SEC = 3600;

Deno.serve(async (req) => {
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !anonKey || !serviceKey) {
    return new Response(JSON.stringify({ error: 'SERVER_MISCONFIGURED' }), { status: 500 });
  }

  const handler = createHandler({
    getCaller: async (authorization) => {
      if (!authorization) return null;
      const userClient = createClient(supabaseUrl, anonKey, {
        global: { headers: { Authorization: authorization } },
      });
      const { data, error } = await userClient.auth.getUser();
      if (error || !data.user) return null;
      return data.user.id;
    },
    buildExport: async (userId) => {
      const admin = createClient(supabaseUrl, serviceKey);
      const { data, error } = await admin.rpc('build_account_export', { p_user: userId });
      if (error) throw new Error(error.message);
      return data;
    },
    putSignedDownload: async (userId, payload) => {
      const admin = createClient(supabaseUrl, serviceKey);
      const path = `${userId}/${Date.now()}.json`;
      const body = JSON.stringify(payload);
      const { error: upErr } = await admin.storage.from(BUCKET).upload(path, body, {
        contentType: 'application/json',
        upsert: true,
      });
      if (upErr) {
        // 버킷 없으면 인라인 폴백
        return null;
      }
      const { data: signed, error: signErr } = await admin.storage
        .from(BUCKET)
        .createSignedUrl(path, SIGNED_TTL_SEC);
      if (signErr || !signed?.signedUrl) return null;
      const expiresAt = new Date(Date.now() + SIGNED_TTL_SEC * 1000).toISOString();
      return { url: signed.signedUrl, expires_at: expiresAt };
    },
  });

  return handler(req);
});
