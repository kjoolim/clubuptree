// push-dispatch — Web Push (VAPID + aes128gcm) · 재시도 · PUSH_DISPATCH_SECRET 전용 인증
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

import { checkPushDispatchAuth } from './auth.ts';
import { canSendWebPush, groupDueNotifications } from './group.ts';
import { resolvePushCopy } from './resolveCopy.ts';
import { classifyTokenStatus, decideNotificationPush } from './result.ts';
import { sendWebPush } from './send.ts';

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
  retry_count: number;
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

  const auth = checkPushDispatchAuth(
    req.headers.get('Authorization'),
    Deno.env.get('PUSH_DISPATCH_SECRET'),
  );
  if (!auth.ok) {
    return new Response(JSON.stringify({ error: auth.error }), { status: auth.status });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceKey) {
    return new Response(JSON.stringify({ error: 'SERVER_MISCONFIGURED' }), { status: 500 });
  }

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

  let sentGroups = 0;

  for (const [, rows] of groups) {
    const primary = rows[0]!;
    const ids = rows.map((r) => r.id);
    const maxRetry = Math.max(...rows.map((r) => r.retry_count ?? 0));

    const { data: tokens } = await admin
      .from('push_tokens')
      .select('token, platform, web_keys')
      .eq('user_id', primary.user_id);

    const tokenRows = (tokens ?? []) as TokenRow[];
    let anySent = false;

    for (const t of tokenRows) {
      if (
        !canSendWebPush({
          vapidPublic,
          vapidPrivate,
          platform: t.platform,
          webKeys: t.web_keys,
        })
      ) {
        continue;
      }

      try {
        const copy = resolvePushCopy(
          primary.title_key,
          primary.body_key,
          primary.params ?? {},
        );
        const result = await sendWebPush({
          endpoint: t.token,
          p256dh: t.web_keys!.p256dh!,
          auth: t.web_keys!.auth!,
          payload: {
            title: copy.title,
            body: copy.body,
            title_key: primary.title_key,
            body_key: primary.body_key,
            params: primary.params,
            deeplink: primary.deeplink,
            count: rows.length,
          },
          vapidPublic: vapidPublic!,
          vapidPrivate: vapidPrivate!,
          vapidSubject,
        });

        const classified = classifyTokenStatus(result.status);
        if (classified.kind === 'sent') {
          anySent = true;
        } else if (classified.kind === 'delete_token') {
          await admin.rpc('delete_push_token_service', { p_token: t.token });
        }
      } catch {
        // 네트워크 등 → 재시도로 처리
      }
    }

    const decision = decideNotificationPush({
      tokenCount: tokenRows.length,
      anySent,
      currentRetryCount: maxRetry,
    });

    if (decision.action === 'mark_sent') {
      await admin.rpc('mark_notifications_sent', { p_ids: ids });
      sentGroups += 1;
    } else if (decision.action === 'increment_retry') {
      await admin.rpc('increment_notification_retries', { p_ids: ids });
    } else {
      await admin.rpc('mark_notifications_failed', { p_ids: ids });
    }
  }

  return new Response(
    JSON.stringify({ processed: due.length, sent: sentGroups, groups: groups.size }),
    { headers: { 'Content-Type': 'application/json' } },
  );
});
