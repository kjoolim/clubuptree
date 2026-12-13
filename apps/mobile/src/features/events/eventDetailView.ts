import { formatDateLabel, formatTimeLabel, utcToZoned } from '../../lib/datetime';
import { formatCourseNameDisplay } from '../teams/startCourse';

/** SCR-102 참석자 격자: 6열 두 줄까지, 나머지는 "+n명 더 보기" (IMPLEMENTATION_GUIDE §5.2) */
export const ATTENDEE_PREVIEW = 12;

export type RsvpState = 'going' | 'not_going' | 'maybe' | 'waitlist';

/** '12월 12일 (토) 오후 3:00 – 6:00'. 같은 날 같은 오전/오후면 끝 시각의 오전/오후를 뺀다 */
export function timeRangeLabel(
  startsAt: string,
  endsAt: string | null | undefined,
  tz: string,
  locale: string,
): string {
  const start = utcToZoned(startsAt, tz);
  const head = `${formatDateLabel(start.date, locale)} ${formatTimeLabel(start.time, locale)}`;
  if (!endsAt) return head;
  const end = utcToZoned(endsAt, tz);
  const startTime = formatTimeLabel(start.time, locale);
  let endTime = formatTimeLabel(end.time, locale);
  if (end.date !== start.date) {
    return `${head} – ${formatDateLabel(end.date, locale)} ${endTime}`;
  }
  const meridiem = (s: string) => s.match(/^(오전|오후)\s/)?.[1];
  const m = meridiem(startTime);
  if (m && m === meridiem(endTime)) endTime = endTime.slice(m.length + 1);
  return `${head} – ${endTime}`;
}

/** 응답 마감: 없으면 null, 지났으면 closed */
export function deadlineState(
  deadline: string | null | undefined,
  now: number,
  tz: string,
  locale: string,
): { label: string; closed: boolean } | null {
  if (!deadline) return null;
  const at = utcToZoned(deadline, tz);
  return {
    label: `${formatDateLabel(at.date, locale)} ${formatTimeLabel(at.time, locale)}`,
    closed: new Date(deadline).getTime() < now,
  };
}

/** 장소 행 보조 줄: 코스 · 티오프 (리프레시 정보 카드 2행 자막) */
export function placeDetailLine(input: {
  courseName?: string | null;
  teeTime?: string | null;
  tz: string;
  locale: string;
  courseLabel: (name: string) => string;
  teeLabel: (time: string) => string;
}): string | null {
  const parts: string[] = [];
  if (input.courseName) parts.push(input.courseLabel(formatCourseNameDisplay(input.courseName)));
  if (input.teeTime) {
    const time = formatTimeLabel(utcToZoned(input.teeTime, input.tz).time, input.locale);
    parts.push(input.teeLabel(time));
  }
  return parts.length > 0 ? parts.join(' · ') : null;
}

/**
 * 진행자 행의 편짜기·조편성 진입 (목업 "편짜기 보기", 감사 §2.1 종목별 주요 버튼)
 * 권한자는 언제나 "하기", 회원은 편성이 확정된 뒤에만 "보기"
 */
export function pairingAction(input: {
  sport: 'golf' | 'jokgu' | 'badminton' | undefined;
  canPair: boolean;
  sheetStatus: 'editing' | 'final' | null;
}): { labelKey: string; path: 'groups' | 'teams' } | null {
  if (!input.sport || input.sport === 'badminton') return null;
  const golf = input.sport === 'golf';
  if (input.canPair) {
    return golf
      ? { labelKey: 'events.detail.groupsMake', path: 'groups' }
      : { labelKey: 'events.detail.teamsMake', path: 'teams' };
  }
  if (input.sheetStatus !== 'final') return null;
  return golf
    ? { labelKey: 'events.detail.groupsMine', path: 'groups' }
    : { labelKey: 'events.detail.teamsView', path: 'teams' };
}

/** 응답 버튼을 누른 직후 보여 줄 값 (서버 결과가 오면 다시 불러온다) */
export function optimisticRsvp<
  T extends { my_rsvp?: { status: RsvpState; waitlist_pos?: number | null } | null; going_count: number },
>(detail: T, status: Exclude<RsvpState, 'waitlist'>): T {
  const wasGoing = detail.my_rsvp?.status === 'going';
  const delta = status === 'going' ? (wasGoing ? 0 : 1) : wasGoing ? -1 : 0;
  return {
    ...detail,
    my_rsvp: { status, waitlist_pos: null },
    going_count: Math.max(0, detail.going_count + delta),
  };
}

/** 참석 응답 XP (FR-C01, 06 §4 · 목업 EventDetail "+5 XP") */
export const RSVP_XP = 5;

/** 하단 응답 영역 위 문장 (목업 "참석으로 응답했어요 · +5 XP") */
export function responseStatus(
  mine: RsvpState | undefined,
  waitlistPos: number | null | undefined,
  closed: boolean,
): { key: string; params?: Record<string, number>; tone: 'success' | 'warning' | 'muted' } | null {
  if (mine === 'waitlist') {
    return { key: 'events.detail.status.waitlist', params: { pos: waitlistPos ?? 1 }, tone: 'warning' };
  }
  if (mine === 'going' || mine === 'not_going' || mine === 'maybe') {
    return { key: `events.detail.status.${mine}`, params: { xp: RSVP_XP }, tone: 'success' };
  }
  if (closed) return { key: 'events.detail.status.closed', tone: 'muted' };
  return null;
}

/** 참석자 원 안 글자: 이름 첫 글자 */
export function initialOf(name: string): string {
  return Array.from(name.trim())[0] ?? '?';
}

/** 참석자 격자: 처음 12명, 펼치면 전부 */
export function visibleAttendees<T>(going: T[], expanded: boolean): { shown: T[]; more: number } {
  if (expanded || going.length <= ATTENDEE_PREVIEW) return { shown: going, more: 0 };
  return { shown: going.slice(0, ATTENDEE_PREVIEW), more: going.length - ATTENDEE_PREVIEW };
}

/**
 * 일정 카톡 공유 착지 URL (WEB-03 `/e/{id}`, FR-A12 / T-026).
 * OG는 apps/web `/og/event/{id}`가 붙는다.
 */
export function eventShareLandingUrl(webSiteUrl: string, eventId: string): string {
  const base = webSiteUrl.replace(/\/$/, '');
  return `${base}/e/${encodeURIComponent(eventId)}`;
}

/**
 * 마케팅 사이트 URL이 있으면 `/e/{id}`, 없으면 웹앱 `/event/{id}`.
 * 미소유 도메인을 기본값으로 쓰지 않는다 (리뷰 #119).
 */
export function eventShareUrl(
  webSiteUrl: string | null,
  appSiteUrl: string,
  eventId: string,
): string {
  if (webSiteUrl) return eventShareLandingUrl(webSiteUrl, eventId);
  return `${appSiteUrl.replace(/\/$/, '')}/event/${encodeURIComponent(eventId)}`;
}

/** 카톡 공유 글 */
export function eventShareText(input: {
  clubName: string;
  title: string;
  when: string;
  place?: string | null;
  url: string;
  rsvpLine: string;
}): string {
  const lines = [`[${input.clubName}] ${input.title}`, input.when];
  if (input.place) lines.push(input.place);
  lines.push('', input.rsvpLine, input.url);
  return lines.join('\n');
}
