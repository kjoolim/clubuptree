// 족구 편짜기 화면의 순수 계산 (SCR-205, FR-B22·B25). 균형 계산 자체는 core balanceTeams(Edge teams-balance)가 한다.

import { resolveTeamRatings } from "@clubuptree/core";

import type { GroupCardModel } from "../share/groupCard";

/** 팀 구분은 색이 아니라 기호 + 번호 (IMPLEMENTATION_GUIDE §5.8) */
export const TEAM_SYMBOLS = ["●", "▲", "■", "◆"] as const;

export type TeamPlayer = {
  user_id: string;
  name: string;
  /** 팀 평균에 쓰는 값: 배치 중이거나 기록이 없으면 참가자 평균 (Edge teams-balance와 같은 규칙) */
  rating: number;
  /** 화면에 보이는 실력 점수. 배치 중이면 null */
  shown: number | null;
  /** 명부 자리 계정(앱 미가입) */
  is_placeholder?: boolean;
};

export type TeamRow = { no: number; members: TeamPlayer[]; average: number | null };

type Translate = (key: string, opts?: Record<string, unknown>) => string;

export function teamSymbol(no: number): string {
  return TEAM_SYMBOLS[(no - 1) % TEAM_SYMBOLS.length] ?? "●";
}

/** 참석자 + 실력 점수 → 화면용 선수. 배치 중·기록 없음은 core resolveTeamRatings 규칙으로 채운다 */
export function buildTeamPlayers(
  going: { user_id: string; name: string; is_placeholder?: boolean }[],
  ratings: Record<string, { value: number; provisional: boolean }>,
): TeamPlayer[] {
  const resolved = resolveTeamRatings(
    going.map((g) => ({
      id: g.user_id,
      value: ratings[g.user_id]?.value ?? null,
      provisional: ratings[g.user_id]?.provisional ?? true,
    })),
  );
  return going.map((g) => ({
    user_id: g.user_id,
    name: g.name,
    rating: resolved.effective[g.user_id]!,
    shown: resolved.shown[g.user_id] ?? null,
    is_placeholder: Boolean(g.is_placeholder),
  }));
}

export function buildTeamRows(
  players: TeamPlayer[],
  assignment: Record<string, number | null>,
  count: number,
): TeamRow[] {
  return Array.from({ length: count }, (_, i) => {
    const members = players.filter((p) => assignment[p.user_id] === i + 1);
    const average = members.length
      ? members.reduce((s, p) => s + p.rating, 0) / members.length
      : null;
    return { no: i + 1, members, average };
  });
}

/** 팀 평균 차이 (빈 팀은 빼고, 두 팀 이상일 때만) */
export function teamSpread(rows: TeamRow[]): number {
  const vals = rows.map((r) => r.average).filter((a): a is number => a != null);
  if (vals.length < 2) return 0;
  return Math.round(Math.max(...vals) - Math.min(...vals));
}

/** 하단 균형 문장: 50점 이상이면 경고 (FR-B22, T-033 DoD) */
export const SPREAD_WARN = 50;

export function formatRating(value: number, locale: string): string {
  return Math.round(value).toLocaleString(locale === "en" ? "en-US" : "ko-KR");
}

/** 카톡에 붙여 넣는 편성 글 (감사 2026-12-10 §2.4: 팀별 명단) */
export function buildTeamsShareText(
  input: { clubName: string; title: string; dateLabel: string; rows: TeamRow[]; locale: string },
  t: Translate,
): string {
  const lines = [
    t("teams.share.heading", { club: input.clubName, title: input.title }),
    input.dateLabel,
  ];
  for (const row of input.rows) {
    lines.push(
      "",
      row.average != null
        ? t("teams.share.teamWithAvg", {
            team: `${teamSymbol(row.no)} ${t("teams.teamLabel", { n: row.no })}`,
            avg: formatRating(row.average, input.locale),
          })
        : `${teamSymbol(row.no)} ${t("teams.teamLabel", { n: row.no })}`,
      row.members.map((m) => m.name).join(", "),
    );
  }
  lines.push("", t("teams.share.footer", { n: teamSpread(input.rows) }));
  return lines.join("\n");
}

/** 공유 이미지 카드: 골프 조편성 카드와 같은 틀(팀 = 칸, 선수 옆에 실력 점수) */
export function buildTeamCardModel(
  input: { clubName: string; title: string; subtitle: string; rows: TeamRow[]; locale: string },
  t: Translate,
): GroupCardModel {
  return {
    clubName: input.clubName,
    title: t("teams.share.cardTitle", { title: input.title }),
    subtitle: input.subtitle,
    captainLabel: "",
    groups: input.rows.map((row) => ({
      label: `${teamSymbol(row.no)} ${t("teams.teamLabel", { n: row.no })}`,
      meta: t("teams.avg", {
        avg: row.average != null ? formatRating(row.average, input.locale) : "–",
        count: row.members.length,
      }),
      members: row.members.map((m) => ({
        name: m.name,
        handicap: m.shown != null ? formatRating(m.shown, input.locale) : t("teams.provisional"),
        captain: false,
      })),
    })),
    footer: `${t("teams.share.footer", { n: teamSpread(input.rows) })} · ${t("groups.share.brand")}`,
  };
}

/** 끌어 놓은 곳 찾기: 화면 좌표(x, y)가 들어간 칸. 0은 "아직 안 정한 회원" */
export type DropZone = { key: number; x: number; y: number; width: number; height: number };

export function zoneAt(zones: DropZone[], x: number, y: number): number | null {
  const hit = zones.find((z) => x >= z.x && x <= z.x + z.width && y >= z.y && y <= z.y + z.height);
  return hit ? hit.key : null;
}
