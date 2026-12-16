// 골프 조편성 화면의 순수 계산 (SCR-206, FR-B13·B15·B17). 균형 계산 자체는 core balanceTeams가 한다.

import { startSlots, type StartMode } from '@clubuptree/core';

import { addMinutesSameDay, isTime } from '../../lib/datetime';
import type { GroupCardModel } from '../share/groupCard';

export type GroupPlayerGender = 'male' | 'female' | 'other' | null;

export type GroupPlayer = {
  user_id: string;
  name: string;
  /** 확정 핸디. 배치 중이거나 기록이 없으면 null */
  handicap: number | null;
  /** 조편성 권한자만. 미입력·other는 null로 중립 */
  gender?: GroupPlayerGender;
  /** 명부 자리 계정(앱 미가입) */
  is_placeholder?: boolean;
};

export type GroupGenderSummary = { male: number; female: number; unknown: number };

/** 조 카드용 남·여·미입력 수 (권한자 화면) */
export function summarizeGroupGender(members: { gender?: GroupPlayerGender }[]): GroupGenderSummary {
  let male = 0;
  let female = 0;
  let unknown = 0;
  for (const m of members) {
    if (m.gender === 'male') male += 1;
    else if (m.gender === 'female') female += 1;
    else unknown += 1;
  }
  return { male, female, unknown };
}

export type GroupMeta = { tee: string; course: string };

export type GroupMember = GroupPlayer & { captain: boolean };

export type GroupRow = { no: number; meta: GroupMeta; members: GroupMember[] };

export const TEE_INTERVALS = [7, 8, 10] as const;
export const MAX_COURSE_LENGTH = 20;

export function formatHandicap(h: number | null): string {
  if (h == null) return '—';
  return String(Math.round(h * 10) / 10);
}

/** 조별 평균 핸디 (확정 핸디만). 확정 핸디가 없는 조는 null */
export function groupAverages(
  players: GroupPlayer[],
  assignment: Record<string, number | null>,
  count: number,
): (number | null)[] {
  const sums = Array.from({ length: count }, () => ({ sum: 0, n: 0 }));
  for (const p of players) {
    const no = assignment[p.user_id];
    if (no == null || p.handicap == null) continue;
    const bucket = sums[no - 1];
    if (!bucket) continue;
    bucket.sum += p.handicap;
    bucket.n += 1;
  }
  return sums.map((s) => (s.n ? s.sum / s.n : null));
}

export function averageSpread(averages: (number | null)[]): number {
  const vals = averages.filter((a): a is number => a != null);
  if (vals.length < 2) return 0;
  return Math.round((Math.max(...vals) - Math.min(...vals)) * 10) / 10;
}

/**
 * 첫 티타임·간격·시작 방식으로 조별 티타임과 시작 코스를 채운다 (core startSlots).
 * 자정을 넘기는 조의 티타임은 빈칸
 */
export function fillStarts(
  first: string,
  intervalMin: number,
  count: number,
  mode: StartMode,
  courseLabels: readonly [string, string],
): GroupMeta[] {
  return startSlots(count, intervalMin, mode).map((slot) => ({
    tee: isTime(first) ? (addMinutesSameDay(first, slot.offsetMin) ?? '') : '',
    course: courseLabels[slot.course],
  }));
}

/** 조 수가 바뀌어도 이미 적은 티타임·코스는 남긴다 */
export function resizeMeta(meta: GroupMeta[], count: number): GroupMeta[] {
  return Array.from({ length: count }, (_, i) => meta[i] ?? { tee: '', course: '' });
}

/** 조장 먼저, 그다음 핸디 낮은 순(기록 없는 회원은 뒤), 같으면 이름순 */
export function buildGroupRows(
  players: GroupPlayer[],
  assignment: Record<string, number | null>,
  captains: Record<number, string>,
  meta: GroupMeta[],
  count: number,
): GroupRow[] {
  return Array.from({ length: count }, (_, i) => {
    const no = i + 1;
    const captainId = captains[i];
    const members = players
      .filter((p) => assignment[p.user_id] === no)
      .map((p) => ({ ...p, captain: p.user_id === captainId }))
      .sort((a, b) => {
        if (a.captain !== b.captain) return a.captain ? -1 : 1;
        const ha = a.handicap ?? Number.POSITIVE_INFINITY;
        const hb = b.handicap ?? Number.POSITIVE_INFINITY;
        if (ha !== hb) return ha - hb;
        return a.name.localeCompare(b.name, 'ko');
      });
    return { no, meta: meta[i] ?? { tee: '', course: '' }, members };
  });
}

export function findMyGroup(rows: GroupRow[], userId: string | undefined): GroupRow | null {
  if (!userId) return null;
  return rows.find((r) => r.members.some((m) => m.user_id === userId)) ?? null;
}

type Translate = (key: string, opts?: Record<string, unknown>) => string;

/** "1조 · 오전 7:12 · OUT" 의 뒷부분 */
export function groupMetaLabel(meta: GroupMeta, timeLabel: (hhmm: string) => string): string {
  return [meta.tee ? timeLabel(meta.tee) : '', meta.course.trim()].filter(Boolean).join(' · ');
}

/** 카톡에 붙여 넣는 조편성 글 (감사 2026-12-10 §2.5: 조별 명단·조장·티타임). spread가 null이면 이름만 */
export function buildGroupsShareText(
  input: {
    clubName: string;
    title: string;
    dateLabel: string;
    rows: GroupRow[];
    /** 회원 보기처럼 핸디를 모르면 null — 마지막 줄을 뺀다 */
    spread: number | null;
    timeLabel: (hhmm: string) => string;
  },
  t: Translate,
): string {
  const lines = [
    t('groups.share.heading', { club: input.clubName, title: input.title }),
    input.dateLabel,
    '',
  ];
  for (const row of input.rows) {
    const meta = groupMetaLabel(row.meta, input.timeLabel);
    lines.push(
      meta
        ? t('groups.share.groupWithMeta', { n: row.no, meta })
        : t('groups.groupLabel', { n: row.no }),
    );
    lines.push(
      row.members
        .map((m) =>
          input.spread == null
            ? t(m.captain ? 'groups.share.captainName' : 'groups.share.name', { name: m.name })
            : t(m.captain ? 'groups.share.captainMember' : 'groups.share.member', {
                name: m.name,
                handicap: formatHandicap(m.handicap),
              }),
        )
        .join(', '),
    );
  }
  if (input.spread != null) lines.push('', t('groups.share.footer', { n: input.spread }));
  return lines.join('\n');
}

export function buildGroupCardModel(
  input: {
    clubName: string;
    title: string;
    subtitle: string;
    rows: GroupRow[];
    spread: number | null;
    showHandicap: boolean;
    timeLabel: (hhmm: string) => string;
  },
  t: Translate,
): GroupCardModel {
  return {
    clubName: input.clubName,
    title: t('groups.share.cardTitle', { title: input.title }),
    subtitle: input.subtitle,
    captainLabel: t('groups.captain'),
    groups: input.rows.map((row) => ({
      label: t('groups.groupLabel', { n: row.no }),
      meta: groupMetaLabel(row.meta, input.timeLabel) || t('groups.share.noMeta'),
      members: row.members.map((m) => ({
        name: m.name,
        handicap: input.showHandicap ? formatHandicap(m.handicap) : '',
        captain: m.captain,
      })),
    })),
    footer:
      input.spread != null && input.showHandicap
        ? `${t('groups.share.footer', { n: input.spread })} · ${t('groups.share.brand')}`
        : t('groups.share.brand'),
  };
}

/** 티오프 코스 이름: 일정 장소에 코스 이름(골프장 연결 시 실제 코스)이 있으면 그것, 없으면 클럽 기본값 OUT/IN (FR-B18·B28 ④) */
export function courseLabelsFor(
  placeLabels: readonly string[] | null | undefined,
  clubLabels: readonly [string, string],
): readonly [string, string] {
  const [a, b] = placeLabels ?? [];
  return a && b && placeLabels?.length === 2 ? [a, b] : clubLabels;
}

/** 조편성 후보에 아직 없는 활성 회원 (참석 미응답·불참·미정·대기) */
export function addableGroupMembers<T extends { user_id: string }>(
  members: T[],
  goingIds: Iterable<string>,
): T[] {
  const going = new Set(goingIds);
  return members.filter((m) => !going.has(m.user_id));
}

/** 자동 조편성 실패를 인원 0 / 조 인원 불일치 / 제약 충돌로 나눈다 */
export function groupsBalanceFailureKey(input: {
  playerCount: number;
  fits: boolean;
  errorName: string;
}): string {
  if (input.playerCount <= 0) return 'groups.noGoing';
  if (!input.fits || input.errorName === 'VALIDATION_FAILED') return 'groups.sizeMismatch';
  if (input.errorName === 'CONSTRAINT_CONFLICT') return 'groups.constraintConflict';
  return 'groups.balanceError';
}
