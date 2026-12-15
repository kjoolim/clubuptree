import type { RealtimeChannel } from '@supabase/supabase-js';
import { z } from 'zod';

import { getSupabase } from '../../lib/supabase/client';
import { getMyEventSettlementSummary } from '../settlement/api';
import { PERMANENT_RSVP_ERRORS } from './rsvpPayload';

const rsvpResult = z.object({
  status: z.enum(['going', 'not_going', 'maybe', 'waitlist']),
  waitlist_pos: z.number().nullable().optional(),
  /** T-050: 일정당 첫 응답 시 지급된 XP (없으면 0) */
  xp_awarded: z.number().int().nonnegative().optional(),
});

export type RsvpStatus = z.infer<typeof rsvpResult>['status'];
export type RsvpResult = z.infer<typeof rsvpResult>;

export async function rsvpEvent(
  eventId: string,
  status: Exclude<RsvpStatus, 'waitlist'>,
  key: string,
): Promise<RsvpResult> {
  const { data, error } = await getSupabase().rpc('rsvp', {
    p_event_id: eventId,
    p_status: status,
    p_idempotency_key: key,
  });
  if (error) {
    const msg = error.message ?? '';
    const code = PERMANENT_RSVP_ERRORS.find((c) => msg.includes(c));
    const e = new Error(code ?? (msg || 'NETWORK'));
    e.name = code ?? 'NETWORK';
    throw e;
  }
  return rsvpResult.parse(data);
}

/** CLU-162 / FR-A05·A21: 운영진·진행자가 회원(명부 포함) 참석 응답을 대신 입력 */
export async function setMemberRsvp(
  eventId: string,
  memberId: string,
  status: Exclude<RsvpStatus, 'waitlist'>,
): Promise<RsvpResult> {
  const { data, error } = await getSupabase().rpc('set_member_rsvp', {
    p_event_id: eventId,
    p_member_id: memberId,
    p_status: status,
  });
  if (error) {
    const msg = error.message ?? '';
    const code = PERMANENT_RSVP_ERRORS.find((c) => msg.includes(c));
    const e = new Error(code ?? (msg || 'NETWORK'));
    e.name = code ?? 'NETWORK';
    throw e;
  }
  return rsvpResult.parse(data);
}

export async function canManageAttendance(eventId: string): Promise<boolean> {
  const { data, error } = await getSupabase().rpc('can_manage_attendance', {
    p_event: eventId,
  });
  if (error) throw error;
  return Boolean(data);
}

const rosterMemberSchema = z.object({
  user_id: z.string().uuid(),
  name: z.string(),
  is_placeholder: z.boolean(),
  status: z.enum(['going', 'not_going', 'maybe', 'waitlist']).nullable().optional(),
  waitlist_pos: z.number().nullable().optional(),
  set_by_admin: z.boolean(),
});

export type EventRsvpRosterMember = z.infer<typeof rosterMemberSchema>;

/** 운영자용 회원별 참석 응답 명부 (SCR-102 참석자 영역) */
export async function listEventRsvpRoster(eventId: string): Promise<EventRsvpRosterMember[]> {
  const { data, error } = await getSupabase().rpc('list_event_rsvp_roster', {
    p_event_id: eventId,
  });
  if (error) throw error;
  return z.array(rosterMemberSchema).parse(data ?? []);
}

/** 참석 응답이 바뀌면 onChange (SCR-102 참석 인원 실시간). 돌려준 함수로 구독을 끊는다 */
// 같은 일정 화면이 겹쳐 뜨면(수정 후 replace 등) supabase-js가 같은 topic의 구독된 채널을 돌려줘서
// .on()을 더 붙일 수 없다. topic마다 채널 하나를 두고 화면들이 나눠 쓴다.
const rsvpChannels = new Map<string, { channel: RealtimeChannel; listeners: Set<() => void> }>();

export function subscribeEventRsvps(eventId: string, onChange: () => void): () => void {
  const supabase = getSupabase();
  const topic = `event:${eventId}:rsvp`;
  let entry = rsvpChannels.get(topic);
  if (!entry) {
    const listeners = new Set<() => void>();
    const channel = supabase
      .channel(topic, { config: { private: true } })
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'event_rsvps', filter: `event_id=eq.${eventId}` },
        () => listeners.forEach((fn) => fn()),
      )
      .subscribe();
    entry = { channel, listeners };
    rsvpChannels.set(topic, entry);
  }
  const shared = entry;
  shared.listeners.add(onChange);
  return () => {
    shared.listeners.delete(onChange);
    if (shared.listeners.size === 0 && rsvpChannels.get(topic) === shared) {
      rsvpChannels.delete(topic);
      void supabase.removeChannel(shared.channel);
    }
  };
}

export async function listClubEvents(clubId: string, from?: string) {
  const { data, error } = await getSupabase().rpc(
    'list_club_events',
    from ? { p_club_id: clubId, p_from: from } : { p_club_id: clubId },
  );
  if (error) throw error;
  return z
    .array(
      z.object({
        id: z.string().uuid(),
        title: z.string(),
        starts_at: z.string(),
        ends_at: z.string().nullable().optional(),
        place_name: z.string().nullable().optional(),
        capacity: z.number().nullable().optional(),
        cancelled_at: z.string().nullable().optional(),
        going_count: z.number(),
      }),
    )
    .parse(data ?? []);
}

const eventDetailSchema = z.object({
  event: z.object({
    id: z.string().uuid(),
    club_id: z.string().uuid(),
    title: z.string(),
    starts_at: z.string(),
    ends_at: z.string().nullable().optional(),
    place_name: z.string().nullable().optional(),
    place_url: z.string().nullable().optional(),
    capacity: z.number().nullable().optional(),
    rsvp_deadline: z.string().nullable().optional(),
    kind: z.string(),
    handicap_policy_id: z.string().uuid().nullable().optional(),
    series_id: z.string().uuid().nullable().optional(),
    cancelled_at: z.string().nullable().optional(),
    cancel_reason: z.string().nullable().optional(),
    // getEventForEdit과 같이 events에서 보강 (코스·티오프 표시, 06 §4 / SCR-102)
    round_kind: z.enum(['screen', 'field']).nullable().optional().default(null),
    course_name: z.string().nullable().optional().default(null),
    tee_time: z.string().nullable().optional().default(null),
  }),
  my_rsvp: z
    .object({
      status: z.enum(['going', 'not_going', 'maybe', 'waitlist']),
      waitlist_pos: z.number().nullable().optional(),
    })
    .nullable()
    .optional(),
  going: z.array(z.object({ user_id: z.string().uuid(), name: z.string() })),
  going_count: z.number(),
  waitlist_count: z.number(),
  maybe_count: z.number().optional().default(0),
  not_going_count: z.number().optional().default(0),
  facilitators: z
    .array(z.object({ user_id: z.string().uuid(), name: z.string() }))
    .optional()
    .default([]),
  team_sheet_status: z.enum(['editing', 'final']).nullable().optional().default(null),
  /** CLU-186: 일정 구성 항목 요약 */
  items: z
    .array(
      z.object({
        id: z.string().uuid(),
        kind: z.enum(['round', 'lunch', 'dinner', 'other']),
        title: z.string(),
        my_attending: z.boolean().nullable().optional(),
        attending_count: z.number().int().optional().default(0),
      }),
    )
    .optional()
    .default([]),
  my_item_summary: z.string().nullable().optional().default(null),
  /** CLU-186 PR4: 클라이언트 보강 */
  my_settlement_summary: z
    .object({
      item_id: z.string().uuid(),
      title: z.string(),
      amount: z.number().int(),
      transfer_status: z.enum(['none', 'claimed', 'confirmed']),
      delta: z.number().nullable(),
    })
    .nullable()
    .optional()
    .default(null),
});

const eventGolfCols = z.object({
  round_kind: z.enum(['screen', 'field']).nullable(),
  course_name: z.string().nullable(),
  tee_time: z.string().nullable(),
});

export async function getEventDetail(eventId: string) {
  const sb = getSupabase();
  const { data, error } = await sb.rpc('get_event_detail', { p_event_id: eventId });
  if (error) throw error;
  const detail = eventDetailSchema.parse(data);
  // RPC에 없는 골프 열은 events에서 보강 (마이그레이션 없이, getEventForEdit 패턴)
  const { data: golf, error: golfError } = await sb
    .from('events')
    .select('round_kind, course_name, tee_time')
    .eq('id', eventId)
    .maybeSingle();
  if (golfError) throw golfError;
  const mySettlement = await getMyEventSettlementSummary(eventId).catch(() => null);
  const withSettlement = {
    ...detail,
    my_settlement_summary: mySettlement,
  };
  if (golf) {
    const cols = eventGolfCols.parse(golf);
    return {
      ...withSettlement,
      event: {
        ...withSettlement.event,
        round_kind: cols.round_kind,
        course_name: cols.course_name,
        tee_time: cols.tee_time,
      },
    };
  }
  return withSettlement;
}
