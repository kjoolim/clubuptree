import { z } from 'zod';

import { getSupabase } from '../../lib/supabase/client';

const noticeListItem = z.object({
  id: z.string().uuid(),
  club_id: z.string().uuid().optional(),
  title: z.string(),
  body: z.string().optional(),
  pinned: z.boolean(),
  created_at: z.string(),
  updated_at: z.string().optional(),
  read_count: z.number(),
  read_by_me: z.boolean().optional(),
});

const pinnedItem = z.object({
  id: z.string().uuid(),
  title: z.string(),
  pinned: z.boolean(),
  created_at: z.string(),
  read_count: z.number(),
});

export async function upsertNotice(input: {
  id?: string;
  club_id: string;
  title: string;
  body: string;
  pinned?: boolean;
}) {
  const { data, error } = await getSupabase().rpc('upsert_notice', {
    p_notice: input,
  });
  if (error) throw error;
  return z.string().uuid().parse(data);
}

export async function listClubNotices(clubId: string) {
  const { data, error } = await getSupabase().rpc('list_club_notices', { p_club_id: clubId });
  if (error) throw error;
  return z.array(noticeListItem).parse(data ?? []);
}

export async function listPinnedNotices(clubId: string) {
  const { data, error } = await getSupabase().rpc('list_pinned_notices', { p_club_id: clubId });
  if (error) throw error;
  return z.array(pinnedItem).parse(data ?? []);
}

export async function getNoticeDetail(noticeId: string) {
  const { data, error } = await getSupabase().rpc('get_notice_detail', { p_notice_id: noticeId });
  if (error) throw error;
  return noticeListItem
    .extend({
      body: z.string(),
      club_id: z.string().uuid(),
      read_by_me: z.boolean(),
    })
    .parse(data);
}

export async function markNoticeRead(noticeId: string) {
  const { data, error } = await getSupabase().rpc('mark_notice_read', { p_notice_id: noticeId });
  if (error) throw error;
  return z.object({ ok: z.boolean() }).parse(data);
}
