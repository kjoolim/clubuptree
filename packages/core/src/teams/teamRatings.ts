/** 족구 편짜기에 쓰는 실력 점수 (FR-B22, 05_API teams-balance). Edge teams-balance와 편짜기 화면이 같이 쓴다. */

// Edge _shared로 그대로 복사되므로 상대 import 없이 둔다 (balance.ts의 BalancePlayer와 같은 모양).
type TeamBalancePlayer = { id: string; rating: number; provisional: boolean };

/** 참가자 중 실력 점수가 하나도 없을 때의 기본값 (rating 초기값과 같음) */
export const DEFAULT_TEAM_RATING = 1500;

export type TeamRatingEntry = {
  id: string;
  /** player_ratings.value. 기록이 없으면 null */
  value: number | null;
  /** 경기 수 부족(배치 중). 기록이 없으면 true로 본다 */
  provisional: boolean;
};

export type ResolvedTeamRatings = {
  /** balanceTeams 입력. 배치 중 회원은 rating 대신 clubAverage가 쓰인다 */
  players: TeamBalancePlayer[];
  /** 기록이 있는 참가자의 평균, 아무도 없으면 DEFAULT_TEAM_RATING */
  clubAverage: number;
  /** 팀 평균 계산용 값: 확정이면 그 값, 배치 중·기록 없음이면 clubAverage */
  effective: Record<string, number>;
  /** 화면 표시용: 확정 점수, 배치 중이면 null */
  shown: Record<string, number | null>;
};

export function resolveTeamRatings(entries: TeamRatingEntry[]): ResolvedTeamRatings {
  const known = entries.filter((e) => e.value != null);
  const clubAverage =
    known.length > 0
      ? known.reduce((s, e) => s + (e.value as number), 0) / known.length
      : DEFAULT_TEAM_RATING;
  const settled = (e: TeamRatingEntry) => e.value != null && !e.provisional;
  return {
    players: entries.map((e) => ({
      id: e.id,
      rating: e.value ?? clubAverage,
      provisional: !settled(e),
    })),
    clubAverage,
    effective: Object.fromEntries(
      entries.map((e) => [e.id, settled(e) ? (e.value as number) : clubAverage]),
    ),
    shown: Object.fromEntries(entries.map((e) => [e.id, settled(e) ? (e.value as number) : null])),
  };
}
