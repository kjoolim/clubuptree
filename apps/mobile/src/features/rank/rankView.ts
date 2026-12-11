// SCR-301 랭킹 표시 규칙 (목업 Ranking, IMPLEMENTATION_GUIDE §5.4):
// 점수는 천 단위 구분, 변동 ▲는 좋아진 쪽이면 success·아니면 inkMuted(빨강 금지), 0이면 "–".

import type { LeaderboardMetric, LeaderboardRow } from "./api";

type Translate = (key: string, opts?: Record<string, unknown>) => string;

export type DeltaTone = "success" | "muted";

/** 족구 10경기, 골프 3라운드를 채우면 순위가 생긴다 (04_DATA_MODEL §5) */
export function provisionalMin(metric: LeaderboardMetric) {
  return metric === "elo" ? 10 : 3;
}

export function formatScore(value: number, metric: LeaderboardMetric, locale: string) {
  const digits = metric === "elo" ? 0 : 1;
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(metric === "elo" ? Math.round(value) : value);
}

/** 핸디캡은 낮아질수록 좋다 */
export function formatDelta(
  delta: number,
  metric: LeaderboardMetric,
  locale: string,
): { text: string; tone: DeltaTone } {
  const rounded = Math.round(delta * 10) / 10;
  if (rounded === 0) return { text: "–", tone: "muted" };
  const abs = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(Math.abs(rounded));
  const better = metric === "elo" ? rounded > 0 : rounded < 0;
  return { text: `${rounded > 0 ? "▲" : "▼"} ${abs}`, tone: better ? "success" : "muted" };
}

export function provisionalLine(row: LeaderboardRow, metric: LeaderboardMetric, t: Translate) {
  return t(metric === "elo" ? "rank.provisional" : "rank.provisionalGolf", {
    n: row.games,
    min: provisionalMin(metric),
  });
}

/** 목업 Ranking: 줄은 "24경기 · 18승", 내 순위 카드는 "21경기 14승" */
export function gamesLine(
  row: LeaderboardRow,
  metric: LeaderboardMetric,
  t: Translate,
  variant: "row" | "card" = "row",
) {
  if (metric !== "elo") return t("rank.rounds", { count: row.games });
  if (row.wins == null) return t("rank.games", { count: row.games });
  return t(variant === "card" ? "rank.gamesWinsCard" : "rank.gamesWins", {
    count: row.games,
    wins: row.wins,
  });
}

export function rowMeta(row: LeaderboardRow, metric: LeaderboardMetric, t: Translate) {
  return row.provisional ? provisionalLine(row, metric, t) : gamesLine(row, metric, t);
}

export function displayName(row: LeaderboardRow, isMe: boolean, t: Translate) {
  const name = row.user.nickname ?? t("rank.unknownName");
  return isMe ? t("rank.meName", { name }) : name;
}
