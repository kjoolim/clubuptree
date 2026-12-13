/**
 * 파일럿 KPI 주간 집계 (T-091, PRD §9, 09_PILOT §1·§8.1·§9).
 * 순수 함수 — DB 행·이벤트 로그에서 뽑아 온 카운트를 받아 비율·달성 여부를 계산한다.
 * 스키마·SQL 집계는 후속 마이그레이션 슬롯에서 이 규칙을 그대로 따른다.
 */

/** PRD §9 여섯 지표 ID */
export const KPI_IDS = [
  'join_rate',
  'rsvp_rate',
  'admin_weekly_usage',
  'confirm_rate',
  'wau_rate',
  'admin_satisfaction',
] as const;

export type KpiId = (typeof KPI_IDS)[number];

/**
 * 목표값.
 * - 비율 KPI: 0~1
 * - admin_weekly_usage: 주간 일정·공지 합 최소 건수
 * - admin_satisfaction: 긍정 응답 비율(과반 = 0.5 초과가 아니라 ≥0.5)
 */
export const KPI_TARGETS: Readonly<Record<KpiId, number>> = {
  join_rate: 0.7,
  rsvp_rate: 0.6,
  admin_weekly_usage: 1,
  confirm_rate: 0.8,
  wau_rate: 0.5,
  admin_satisfaction: 0.5,
};

/** 09_PILOT §9: 정식 출시 진행 최소 달성 KPI 개수 */
export const PILOT_LAUNCH_MIN_MET = 4;

const MS_PER_DAY = 86_400_000;
const MS_PER_WEEK = 7 * MS_PER_DAY;

/** 분모 0·음수면 측정 불가(null). 분자는 [0, 분모]로 자른 뒤 0~1 비율. */
export function safeRate(numerator: number, denominator: number): number | null {
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator <= 0) {
    return null;
  }
  const n = Math.max(0, Math.min(numerator, denominator));
  return n / denominator;
}

/** 0~1 비율 → 0~100 정수 퍼센트(반올림). null 유지. */
export function rateAsPercent(rate: number | null): number | null {
  if (rate == null || !Number.isFinite(rate)) return null;
  return Math.round(Math.max(0, Math.min(1, rate)) * 100);
}

export type RateKpiResult = {
  id: Exclude<KpiId, 'admin_weekly_usage'>;
  value: number | null;
  target: number;
  met: boolean | null;
  numerator: number;
  denominator: number;
};

export type UsageKpiResult = {
  id: 'admin_weekly_usage';
  value: number;
  target: number;
  met: boolean;
  eventsCreated: number;
  noticesCreated: number;
};

export type KpiResult = RateKpiResult | UsageKpiResult;

/** 가입률 = active 회원 ÷ 단톡방 인원 (09_PILOT §1) */
export function computeJoinRate(activeMembers: number, chatRosterSize: number): RateKpiResult {
  return rateKpi('join_rate', activeMembers, chatRosterSize);
}

/** 참석 응답률 = 응답 수 ÷ 일정 대상 회원 */
export function computeRsvpRate(responded: number, eligible: number): RateKpiResult {
  return rateKpi('rsvp_rate', responded, eligible);
}

/** 경기 확정률 = 확정 ÷ 입력 */
export function computeConfirmRate(confirmed: number, entered: number): RateKpiResult {
  return rateKpi('confirm_rate', confirmed, entered);
}

/** 회원 주간 활성 = 주간 접속 고유 회원 ÷ 가입(active) 회원 */
export function computeWauRate(weeklyActiveUsers: number, activeMembers: number): RateKpiResult {
  return rateKpi('wau_rate', weeklyActiveUsers, activeMembers);
}

/**
 * 운영진 만족도 = "카톡보다 편하다" 응답 ÷ 인터뷰 응답.
 * 응답이 없으면 측정 불가.
 */
export function computeAdminSatisfaction(
  positiveResponses: number,
  totalResponses: number,
): RateKpiResult {
  return rateKpi('admin_satisfaction', positiveResponses, totalResponses);
}

/** 운영진 주간 사용 = 일정·공지 생성 합 ≥ 1 */
export function computeAdminWeeklyUsage(
  eventsCreated: number,
  noticesCreated: number,
): UsageKpiResult {
  const events = nonNegInt(eventsCreated);
  const notices = nonNegInt(noticesCreated);
  const value = events + notices;
  const target = KPI_TARGETS.admin_weekly_usage;
  return {
    id: 'admin_weekly_usage',
    value,
    target,
    met: value >= target,
    eventsCreated: events,
    noticesCreated: notices,
  };
}

export type WeeklyKpiInput = {
  /** 주 시작(포함) epoch ms — 보통 월요일 00:00 UTC */
  weekStartMs: number;
  activeMembers: number;
  chatRosterSize: number;
  rsvpResponded: number;
  rsvpEligible: number;
  eventsCreated: number;
  noticesCreated: number;
  matchesConfirmed: number;
  matchesEntered: number;
  weeklyActiveUsers: number;
  /** 인터뷰 미실시 주에는 null */
  satisfactionPositive?: number | null;
  satisfactionTotal?: number | null;
};

export type WeeklyKpiReport = {
  weekStartMs: number;
  weekEndMs: number;
  metrics: {
    join_rate: RateKpiResult;
    rsvp_rate: RateKpiResult;
    admin_weekly_usage: UsageKpiResult;
    confirm_rate: RateKpiResult;
    wau_rate: RateKpiResult;
    admin_satisfaction: RateKpiResult;
  };
  /** met === true 인 KPI 수 */
  metCount: number;
  /** met !== null 인 KPI 수(측정 가능) */
  measurableCount: number;
  /** 09_PILOT §9: 측정 가능 중 달성 ≥ PILOT_LAUNCH_MIN_MET */
  launchReady: boolean;
};

/** PRD §9 여섯 KPI를 한 번에 집계·달성 판정 */
export function aggregateWeeklyKpis(input: WeeklyKpiInput): WeeklyKpiReport {
  const weekStartMs = Number.isFinite(input.weekStartMs) ? input.weekStartMs : 0;
  const metrics = {
    join_rate: computeJoinRate(input.activeMembers, input.chatRosterSize),
    rsvp_rate: computeRsvpRate(input.rsvpResponded, input.rsvpEligible),
    admin_weekly_usage: computeAdminWeeklyUsage(input.eventsCreated, input.noticesCreated),
    confirm_rate: computeConfirmRate(input.matchesConfirmed, input.matchesEntered),
    wau_rate: computeWauRate(input.weeklyActiveUsers, input.activeMembers),
    admin_satisfaction: computeAdminSatisfaction(
      input.satisfactionPositive ?? 0,
      input.satisfactionTotal == null ? 0 : input.satisfactionTotal,
    ),
  };

  // satisfactionTotal이 명시적으로 null/undefined이면 미측정으로 둔다
  if (input.satisfactionTotal == null) {
    metrics.admin_satisfaction = {
      id: 'admin_satisfaction',
      value: null,
      target: KPI_TARGETS.admin_satisfaction,
      met: null,
      numerator: 0,
      denominator: 0,
    };
  }

  let metCount = 0;
  let measurableCount = 0;
  for (const id of KPI_IDS) {
    const m = metrics[id];
    if (m.met === null) continue;
    measurableCount += 1;
    if (m.met) metCount += 1;
  }

  return {
    weekStartMs,
    weekEndMs: weekStartMs + MS_PER_WEEK,
    metrics,
    metCount,
    measurableCount,
    launchReady: metCount >= PILOT_LAUNCH_MIN_MET,
  };
}

/**
 * UTC 기준 그 시각이 속한 주(월요일 00:00 ~ 다음 월요일 00:00).
 * 파일럿 주간 리뷰(월요일) 창과 맞춘다. 타임존 보정은 호출 측에서 epoch을 넘긴다.
 */
export function weekBoundsUtc(atMs: number): { startMs: number; endMs: number } {
  const t = Number.isFinite(atMs) ? atMs : 0;
  const d = new Date(t);
  const day = d.getUTCDay(); // 0=Sun … 6=Sat
  const daysFromMonday = (day + 6) % 7;
  const startMs = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - daysFromMonday * MS_PER_DAY;
  return { startMs, endMs: startMs + MS_PER_WEEK };
}

/** 이벤트가 [start, end) 구간에 있는지 */
export function isInWeek(createdAtMs: number, weekStartMs: number, weekEndMs: number): boolean {
  return (
    Number.isFinite(createdAtMs) &&
    createdAtMs >= weekStartMs &&
    createdAtMs < weekEndMs
  );
}

export type AnalyticsEventRow = {
  name: string;
  userId: string | null;
  clubId: string | null;
  createdAtMs: number;
};

/**
 * 이후 클라이언트가 남길 analytics_events.name 후보.
 * SQL 집계·앱 트래커가 같은 문자열을 쓰도록 core에 고정한다.
 */
export const ANALYTICS_EVENT_NAMES = {
  sessionStart: 'session_start',
  eventCreated: 'event_created',
  noticeCreated: 'notice_created',
  rsvpSubmitted: 'rsvp_submitted',
  matchEntered: 'match_entered',
  matchConfirmed: 'match_confirmed',
  memberJoined: 'member_joined',
  pushOptOut: 'push_opt_out',
} as const;

export type AnalyticsEventName =
  (typeof ANALYTICS_EVENT_NAMES)[keyof typeof ANALYTICS_EVENT_NAMES];

export function isAnalyticsEventName(name: string): name is AnalyticsEventName {
  return (Object.values(ANALYTICS_EVENT_NAMES) as string[]).includes(name);
}

export type EventWeekCounts = {
  eventsCreated: number;
  noticesCreated: number;
  matchesEntered: number;
  matchesConfirmed: number;
  rsvpSubmitted: number;
  memberJoined: number;
  pushOptOut: number;
  weeklyActiveUsers: number;
};

/** 한 클럽·한 주 analytics_events 행에서 카운트 요약 (DB 상태 KPI는 별도 입력) */
export function summarizeEventWeek(
  events: readonly AnalyticsEventRow[],
  clubId: string,
  weekStartMs: number,
  weekEndMs: number,
): EventWeekCounts {
  const activeUsers = new Set<string>();
  const counts: EventWeekCounts = {
    eventsCreated: 0,
    noticesCreated: 0,
    matchesEntered: 0,
    matchesConfirmed: 0,
    rsvpSubmitted: 0,
    memberJoined: 0,
    pushOptOut: 0,
    weeklyActiveUsers: 0,
  };

  for (const ev of events) {
    if (ev.clubId !== clubId) continue;
    if (!isInWeek(ev.createdAtMs, weekStartMs, weekEndMs)) continue;

    if (ev.userId) activeUsers.add(ev.userId);

    switch (ev.name) {
      case ANALYTICS_EVENT_NAMES.eventCreated:
        counts.eventsCreated += 1;
        break;
      case ANALYTICS_EVENT_NAMES.noticeCreated:
        counts.noticesCreated += 1;
        break;
      case ANALYTICS_EVENT_NAMES.matchEntered:
        counts.matchesEntered += 1;
        break;
      case ANALYTICS_EVENT_NAMES.matchConfirmed:
        counts.matchesConfirmed += 1;
        break;
      case ANALYTICS_EVENT_NAMES.rsvpSubmitted:
        counts.rsvpSubmitted += 1;
        break;
      case ANALYTICS_EVENT_NAMES.memberJoined:
        counts.memberJoined += 1;
        break;
      case ANALYTICS_EVENT_NAMES.pushOptOut:
        counts.pushOptOut += 1;
        break;
      case ANALYTICS_EVENT_NAMES.sessionStart:
        break;
      default:
        break;
    }
  }

  counts.weeklyActiveUsers = activeUsers.size;
  return counts;
}

function rateKpi(
  id: Exclude<KpiId, 'admin_weekly_usage'>,
  numerator: number,
  denominator: number,
): RateKpiResult {
  const num = nonNegInt(numerator);
  const den = nonNegInt(denominator);
  const value = safeRate(num, den);
  const target = KPI_TARGETS[id];
  return {
    id,
    value,
    target,
    met: value == null ? null : value >= target,
    numerator: num,
    denominator: den,
  };
}

function nonNegInt(n: number): number {
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.floor(n);
}
