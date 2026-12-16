import type { EventRsvpRosterMember } from "./rsvpApi";

export const RSVP_ROSTER_BUCKETS = ["going", "waitlist", "maybe", "not_going", "none"] as const;

export type RsvpRosterBucket = (typeof RSVP_ROSTER_BUCKETS)[number];
export type RsvpRosterFilter = "all" | RsvpRosterBucket;

export type RsvpRosterCounts = Record<RsvpRosterBucket, number>;

/** 응답 없음을 미응답으로 묶는다 (SCR-102 참석 현황, FR-A05) */
export function rsvpRosterBucket(status: EventRsvpRosterMember["status"]): RsvpRosterBucket {
  if (status === "going" || status === "waitlist" || status === "maybe" || status === "not_going") {
    return status;
  }
  return "none";
}

export function countRsvpRoster(members: readonly EventRsvpRosterMember[]): RsvpRosterCounts {
  const counts: RsvpRosterCounts = {
    going: 0,
    waitlist: 0,
    maybe: 0,
    not_going: 0,
    none: 0,
  };
  for (const m of members) {
    counts[rsvpRosterBucket(m.status)] += 1;
  }
  return counts;
}

/** 다섯 상태 합 = 활성 전체 회원 */
export function rsvpRosterTotal(counts: RsvpRosterCounts): number {
  return counts.going + counts.waitlist + counts.maybe + counts.not_going + counts.none;
}

export function filterRsvpRoster(
  members: readonly EventRsvpRosterMember[],
  query: string,
  filter: RsvpRosterFilter,
): EventRsvpRosterMember[] {
  const q = query.trim().toLowerCase();
  return members.filter((m) => {
    if (q && !m.name.toLowerCase().includes(q)) return false;
    if (filter !== "all" && rsvpRosterBucket(m.status) !== filter) return false;
    return true;
  });
}

export function groupRsvpRoster(
  members: readonly EventRsvpRosterMember[],
): Record<RsvpRosterBucket, EventRsvpRosterMember[]> {
  const groups: Record<RsvpRosterBucket, EventRsvpRosterMember[]> = {
    going: [],
    waitlist: [],
    maybe: [],
    not_going: [],
    none: [],
  };
  for (const m of members) {
    groups[rsvpRosterBucket(m.status)].push(m);
  }
  return groups;
}

/** 식사 줄: 일정 참석 전원 + 아직 응답하지 않은 회원 */
export function mealCheckRows<T extends { user_id: string; name: string; is_placeholder: boolean }>(
  goingRows: readonly T[],
  roster: readonly EventRsvpRosterMember[],
): { going: T[]; unanswered: EventRsvpRosterMember[] } {
  const goingIds = new Set(goingRows.map((r) => r.user_id));
  const unanswered = roster.filter(
    (m) => rsvpRosterBucket(m.status) === "none" && !goingIds.has(m.user_id),
  );
  return { going: [...goingRows], unanswered };
}
