// 월례회 결과·시상 공유 글과 이미지 카드 (SCR-208·211, FR-A12·B13·H02, FLOW-06 "결과 카드 공유", 감사 §3.3-7 T-044a)

import type { EventAward } from "../awards/api";
import type { ListCardModel, ListCardRow } from "../share/listCard";
import type { TournamentStandingRow } from "./api";

export type StandingsMode = "gross" | "net";

type Translate = (key: string, opts?: Record<string, unknown>) => string;

type ShareInput = {
  clubName: string;
  title: string;
  dateLabel: string;
  locale: string;
};

const METRIC_KEYS: Record<string, string> = {
  policy_snapshot: "tournament.standings.metric.snapshot",
  handicap_screen: "tournament.standings.metric.screen",
  handicap_field: "tournament.standings.metric.field",
};

export function formatHandicap(value: number, locale: string) {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(value);
}

/** 순위 줄의 보조 줄: 그로스면 네트를, 네트면 그로스·적용 핸디(근거)를 보여 준다 */
export function standingMeta(
  row: TournamentStandingRow,
  mode: StandingsMode,
  locale: string,
  t: Translate,
) {
  const handicap = formatHandicap(row.handicap, locale);
  if (mode === "gross") return t("tournament.standings.metaGross", { net: row.net });
  const metricKey = row.handicap_metric ? METRIC_KEYS[row.handicap_metric] : undefined;
  return metricKey
    ? t("tournament.standings.metaNetWithSource", {
        gross: row.gross,
        handicap,
        source: t(metricKey),
      })
    : t("tournament.standings.metaNet", { gross: row.gross, handicap });
}

export function standingScore(row: TournamentStandingRow, mode: StandingsMode) {
  return mode === "gross" ? row.gross : row.net;
}

function standingRows(
  rows: TournamentStandingRow[],
  mode: StandingsMode,
  locale: string,
  t: Translate,
): ListCardRow[] {
  return rows.map((r) => ({
    rank: String(r.rank),
    highlight: r.rank === 1,
    name: r.name,
    meta: standingMeta(r, mode, locale, t),
    value: String(standingScore(r, mode)),
  }));
}

function awardRows(awards: EventAward[]): ListCardRow[] {
  return awards.map((a) => ({
    name: a.award_name,
    meta: a.prize ?? undefined,
    value: a.user_name,
  }));
}

function awardLine(a: EventAward, t: Translate) {
  return a.prize
    ? t("tournament.share.awardWithPrize", {
        award: a.award_name,
        name: a.user_name,
        prize: a.prize,
      })
    : t("tournament.share.award", { award: a.award_name, name: a.user_name });
}

/** 결과 글: 머리말 → 순위(현재 보는 그로스/네트) → 확정된 시상 */
export function buildResultShareText(
  input: ShareInput & { mode: StandingsMode; rows: TournamentStandingRow[]; awards: EventAward[] },
  t: Translate,
) {
  const lines = [
    t("tournament.share.heading", { club: input.clubName, title: input.title }),
    input.dateLabel,
    "",
    t(`tournament.share.section.${input.mode}`),
    ...input.rows.map((r) =>
      t("tournament.share.row", {
        rank: r.rank,
        name: r.name,
        score: standingScore(r, input.mode),
        meta: standingMeta(r, input.mode, input.locale, t),
      }),
    ),
  ];
  if (input.awards.length) {
    lines.push(
      "",
      t("tournament.share.section.awards"),
      ...input.awards.map((a) => awardLine(a, t)),
    );
  }
  return lines.join("\n");
}

export function buildResultCardModel(
  input: ShareInput & { mode: StandingsMode; rows: TournamentStandingRow[]; awards: EventAward[] },
  t: Translate,
): ListCardModel {
  const sections = [
    {
      heading: t(`tournament.share.section.${input.mode}`),
      rows: standingRows(input.rows, input.mode, input.locale, t),
    },
  ];
  if (input.awards.length) {
    sections.push({ heading: t("tournament.share.section.awards"), rows: awardRows(input.awards) });
  }
  return {
    clubName: input.clubName,
    title: t("tournament.share.cardTitle", { title: input.title }),
    subtitle: t("tournament.share.cardSubtitle", {
      date: input.dateLabel,
      count: input.rows.length,
    }),
    sections,
    footer: t("groups.share.brand"),
  };
}

/** 시상 글: 머리말 → 시상별 수상자(상품) */
export function buildAwardsShareText(input: ShareInput & { awards: EventAward[] }, t: Translate) {
  return [
    t("tournament.share.awardsHeading", { club: input.clubName, title: input.title }),
    input.dateLabel,
    "",
    ...input.awards.map((a) => awardLine(a, t)),
  ].join("\n");
}

export function buildAwardsCardModel(
  input: ShareInput & { awards: EventAward[] },
  t: Translate,
): ListCardModel {
  return {
    clubName: input.clubName,
    title: t("tournament.share.awardsCardTitle", { title: input.title }),
    subtitle: input.dateLabel,
    sections: [{ heading: t("tournament.share.section.awards"), rows: awardRows(input.awards) }],
    footer: t("groups.share.brand"),
  };
}
