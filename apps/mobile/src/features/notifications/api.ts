import { z } from 'zod';

import { getSupabase } from '../../lib/supabase/client';

const prefsSchema = z.object({
  disabled_keys: z.array(z.string()),
  quiet_start: z.number(),
  quiet_end: z.number(),
});

const notificationSchema = z.object({
  id: z.string().uuid(),
  club_id: z.string().uuid().nullable().optional(),
  key: z.string(),
  title_key: z.string(),
  body_key: z.string(),
  params: z.record(z.string(), z.unknown()).optional().default({}),
  deeplink: z.string(),
  scheduled_at: z.string(),
  sent_at: z.string().nullable().optional(),
  read_at: z.string().nullable().optional(),
  created_at: z.string(),
});

export async function listMyNotifications(limit = 50) {
  const { data, error } = await getSupabase().rpc('list_my_notifications', { p_limit: limit });
  if (error) throw error;
  return z.array(notificationSchema).parse(data ?? []);
}

/** 상단 종 아이콘의 새 알림 점 (목업 Main) */
export async function countUnreadNotifications() {
  const rows = await listMyNotifications(50);
  return rows.filter((n) => !n.read_at).length;
}

export async function markNotificationRead(id: string) {
  const { data, error } = await getSupabase().rpc('mark_notification_read', {
    p_notification_id: id,
  });
  if (error) throw error;
  return z.object({ ok: z.boolean() }).parse(data);
}

export async function getNotificationPrefs() {
  const { data, error } = await getSupabase().rpc('get_notification_prefs');
  if (error) throw error;
  return prefsSchema.parse(data);
}

export async function updateNotificationPrefs(patch: {
  disabled_keys?: string[];
  quiet_start?: number;
  quiet_end?: number;
}) {
  const { data, error } = await getSupabase().rpc('update_notification_prefs', { p_patch: patch });
  if (error) throw error;
  return prefsSchema.parse(data);
}

export async function registerPushToken(input: {
  token: string;
  platform: 'ios' | 'android' | 'web';
  web_keys?: { p256dh?: string; auth?: string };
  user_agent?: string;
}) {
  const { error } = await getSupabase().rpc('register_push_token', {
    p_token: input.token,
    p_platform: input.platform,
    p_web_keys: input.web_keys ?? null,
    p_user_agent: input.user_agent ?? null,
  });
  if (error) throw error;
}

export async function unregisterPushToken(token: string) {
  const { error } = await getSupabase().rpc('unregister_push_token', { p_token: token });
  if (error) throw error;
}

export async function countPushSubscribers(clubId: string) {
  const { data, error } = await getSupabase().rpc('count_push_subscribers', { p_club_id: clubId });
  if (error) throw error;
  return z.number().parse(data);
}
