/** 골프 조편성에 쓰는 핸디 (FR-B17, 05_API groups-balance "핸디 스냅샷 또는 클럽 핸디캡 기준"). */

// Edge _shared로 그대로 복사되므로 상대 import 없이 둔다 (balance.ts의 BalancePlayer와 같은 모양).
type GroupBalancePlayer = { id: string; rating: number; provisional?: boolean };

export const MIN_GROUPS = 2;
export const MAX_GROUPS = 12;
export const MIN_GROUP_SIZE = 2;
export const MAX_GROUP_SIZE = 4;

export type GroupHandicapEntry = {
  id: string;
  /** 대회 고정 핸디 또는 클럽 핸디캡. 기록이 없으면 null */
  value: number | null;
  /** 라운드 수 부족(배치 중)이거나 기록 없음 */
  provisional: boolean;
};

export type ResolvedGroupHandicaps = {
  players: GroupBalancePlayer[];
  /** 배치 중 회원 대신 쓰는 값. 확정 핸디가 하나도 없으면 null(모두 같은 값으로 본다) */
  clubAverage: number | null;
  /** 화면 표시용: 확정 핸디는 그 값, 배치 중이면 null */
  shown: Record<string, number | null>;
};

/**
 * 배치 중이거나 기록이 없는 회원은 확정 핸디 평균으로 채운다(balanceTeams와 같은 규칙).
 * 확정 핸디가 하나도 없으면 모두 0으로 두어 인원만 고르게 나눈다.
 */
export function resolveGroupHandicaps(entries: GroupHandicapEntry[]): ResolvedGroupHandicaps {
  const settled = entries.filter((e) => !e.provisional && e.value != null);
  const clubAverage =
    settled.length > 0
      ? settled.reduce((s, e) => s + (e.value as number), 0) / settled.length
      : null;
  const players = entries.map((e) => {
    const isSettled = !e.provisional && e.value != null;
    return {
      id: e.id,
      rating: isSettled ? (e.value as number) : (clubAverage ?? 0),
      provisional: !isSettled,
    };
  });
  const shown = Object.fromEntries(
    entries.map((e) => [e.id, !e.provisional && e.value != null ? e.value : null]),
  );
  return { players, clubAverage, shown };
}

/**
 * 조 인원에 맞는 기본 조 수: ceil(참석/조 인원), 1~12·참석 수 이하.
 * 참석이 0명이면 1조(빈 조 자리만).
 */
export function defaultGroupCount(playerCount: number, groupSize: number): number {
  if (playerCount <= 0) return 1;
  const size = Math.min(MAX_GROUP_SIZE, Math.max(MIN_GROUP_SIZE, Math.floor(groupSize)));
  return Math.min(MAX_GROUPS, playerCount, Math.ceil(playerCount / size));
}

/** 조 수·인원으로 모두 들어갈 수 있는지 (용량만 본다. 최소 2조는 강제하지 않음) */
export function groupsFit(playerCount: number, groupCount: number, groupSize: number): boolean {
  return (
    groupCount >= 1 &&
    groupCount <= MAX_GROUPS &&
    groupSize >= MIN_GROUP_SIZE &&
    groupSize <= MAX_GROUP_SIZE &&
    playerCount >= groupCount &&
    groupCount * groupSize >= playerCount
  );
}

/** single: 모든 조가 한 코스(OUT)에서 출발 · double: OUT/IN 두 코스에서 번갈아 출발 */
export type StartMode = 'single' | 'double';

export type StartSlot = {
  /** 첫 티타임으로부터 몇 분 뒤 */
  offsetMin: number;
  /** 0 = OUT(첫 코스), 1 = IN(두 번째 코스) */
  course: 0 | 1;
};

/** FR-B18: 조 수가 클럽의 '두 코스 출발 기준 조 수' 이상이면 OUT/IN 동시 출발 */
export function defaultStartMode(groupCount: number, splitMinGroups: number): StartMode {
  return groupCount >= splitMinGroups ? 'double' : 'single';
}

/**
 * 조별 출발 순서 (FR-B18). 두 코스면 같은 시간대에 OUT·IN이 함께 나간다
 * (1조 OUT +0 · 2조 IN +0 · 3조 OUT +간격 · 4조 IN +간격 …).
 */
export function startSlots(groupCount: number, intervalMin: number, mode: StartMode): StartSlot[] {
  const count = Math.max(0, Math.floor(groupCount));
  const step = Math.max(0, intervalMin);
  return Array.from({ length: count }, (_, i) =>
    mode === 'double'
      ? { offsetMin: Math.floor(i / 2) * step, course: (i % 2) as 0 | 1 }
      : { offsetMin: i * step, course: 0 },
  );
}
