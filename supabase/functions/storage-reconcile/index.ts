// T-073: storage-reconcile — cron Bearer → R2 영구 삭제 + DB 대사
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

import { corsPreflightResponse } from '../_shared/cors.ts';
import { createStorageProviderFromEnv } from '../_shared/providers/storage.ts';
import { checkWorkerAuth } from './auth.ts';
import { createHandler, type PurgeCandidate } from './handler.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return corsPreflightResponse();

  const auth = checkWorkerAuth(
    req.headers.get('Authorization'),
    Deno.env.get('STORAGE_RECONCILE_SECRET'),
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
  const storage = createStorageProviderFromEnv(Deno.env);

  const handler = createHandler({
    listPurgeable: async (nowIso) => {
      const { data, error } = await admin.rpc('list_purgeable_media', {
        p_now: nowIso,
      });
      if (error) throw error;
      return (data ?? []) as PurgeCandidate[];
    },
    listObjectKeys: async (prefix) => {
      const entries = await storage.listObjects(prefix, 1000);
      return entries.map((e) => e.key);
    },
    deleteObject: (key) => storage.deleteObject(key),
    purgeHard: async (ids) => {
      const { data, error } = await admin.rpc('purge_media_hard', {
        p_media_ids: ids,
      });
      if (error) throw error;
      return Number(data ?? 0);
    },
    reconcileDb: async (nowIso) => {
      const { data, error } = await admin.rpc('reconcile_club_storage_usage', {
        p_club_id: null,
        p_now: nowIso,
      });
      if (error) throw error;
      const j = data as { clubs?: number; alerts_enqueued?: number };
      return {
        clubs: Number(j?.clubs ?? 0),
        alerts_enqueued: Number(j?.alerts_enqueued ?? 0),
      };
    },
  });

  return handler(req);
});
