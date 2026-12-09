// T-024: push-dispatch — due notifications → Web Push (VAPID) / mark sent; 410 → delete token
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { canSendWebPush, groupDueNotifications, shouldDeletePushToken } from './group.ts';

type DueRow = {
  id: string;
  user_id: string;
  club_id: string | null;
  key: string;
  group_key: string | null;
  title_key: string;
  body_key: string;
  params: Record<string, unknown>;
  deeplink: string;
  scheduled_at: string;
};

type TokenRow = {
  token: string;
  platform: string;
  web_keys: { p256dh?: string; auth?: string } | null;
};

Deno.serve(async (req) => {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'METHOD_NOT_ALLOWED' }), { status: 405 });
  }

  const cronSecret = Deno.env.get('PUSH_DISPATCH_SECRET');
  const auth = req.headers.get('Authorization') ?? '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  if (cronSecret) {
    if (auth !== `Bearer ${cronSecret}` && auth !== `Bearer ${serviceKey}`) {
      return new Response(JSON.stringify({ error: 'FORBIDDEN' }), { status: 403 });
    }
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const admin = createClient(supabaseUrl, serviceKey);

  const { data: dueRaw, error: dueErr } = await admin.rpc('list_due_notifications', { p_limit: 100 });
  if (dueErr) {
    return new Response(JSON.stringify({ error: dueErr.message }), { status: 500 });
  }

  const due = (dueRaw ?? []) as DueRow[];
  if (due.length === 0) {
    return new Response(JSON.stringify({ processed: 0, sent: 0 }), {
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const groups = groupDueNotifications(due);

  const vapidPublic = Deno.env.get('VAPID_PUBLIC_KEY');
  const vapidPrivate = Deno.env.get('VAPID_PRIVATE_KEY');
  const vapidSubject = Deno.env.get('VAPID_SUBJECT') ?? 'mailto:ops@clubuptree.app';

  let sent = 0;
  const allIds: string[] = [];

  for (const [, rows] of groups) {
    const primary = rows[0]!;
    for (const r of rows) allIds.push(r.id);

    const { data: tokens } = await admin
      .from('push_tokens')
      .select('token, platform, web_keys')
      .eq('user_id', primary.user_id);

    const tokenRows = (tokens ?? []) as TokenRow[];
    if (tokenRows.length === 0) {
      sent += 1;
      continue;
    }

    for (const t of tokenRows) {
      if (
        canSendWebPush({
          vapidPublic,
          vapidPrivate,
          platform: t.platform,
          webKeys: t.web_keys,
        })
      ) {
        try {
          const res = await fetch(t.token, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              TTL: '60',
              Authorization: `vapid t=${vapidPublic}, k=${vapidSubject}`,
            },
            body: JSON.stringify({
              title_key: primary.title_key,
              body_key: primary.body_key,
              params: primary.params,
              deeplink: primary.deeplink,
              count: rows.length,
            }),
          });
          if (shouldDeletePushToken(res.status)) {
            await admin.rpc('delete_push_token_service', { p_token: t.token });
          }
        } catch {
          // ignore per-token errors
        }
      }
    }
    sent += 1;
  }

  await admin.rpc('mark_notifications_sent', { p_ids: allIds });

  return new Response(JSON.stringify({ processed: due.length, sent, groups: groups.size }), {
    headers: { 'Content-Type': 'application/json' },
  });
});
