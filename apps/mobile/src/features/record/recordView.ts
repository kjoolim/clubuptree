// 기록 탭 화면 모델 (SCR-201, 목업 Record, IMPLEMENTATION_GUIDE §5.3, T-035a)
// 확인 카드(족구: ●1팀 2:1 ▲2팀(나) + 세트 / 골프: 코스·타수) · 최근 경기 줄(승패·상태)

import { addDays, formatDateLabel, formatTimeLabel, utcToZoned } from "../../lib/datetime";
import type { FeedMatch } from "./api";

type Translate = (key: string, opts?: Record<string, unknown>) => string;

export type JokguSide = { label: string; mine: boolean };

export type PendingCard = {
  id: string;
  header: string;
  jokgu?: { left: JokguSide; right: JokguSide; score: string; sets: string };
  golf?: { title: string; scores: string };
};

export type RecentTone = "waiting" | "confirmed" | "disputed";

export type RecentRow = { id: string; title: string; meta: string; tone: RecentTone };

type Ctx = {
  me: string;
  names: Record<string, string>;
  now: number;
  timeZone: string;
  locale: string;
  t: Translate;
};

const SYMBOLS: Record<number, string> = { 1: "●", 2: "▲" };

function whenLabel(iso: string, ctx: Ctx) {
  const at = utcToZoned(iso, ctx.timeZone);
  const today = utcToZoned(new Date(ctx.now), ctx.timeZone).date;
  const time = formatTimeLabel(at.time, ctx.locale);
  if (at.date === today) return ctx.t("record.when.today", { time });
  if (at.date === addDays(today, -1)) return ctx.t("record.when.yesterday", { time });
  return ctx.t("record.when.date", { date: formatDateLabel(at.date, ctx.locale), time });
}

function nameOf(userId: string, ctx: Ctx) {
  return ctx.names[userId] ?? ctx.t("record.unknownMember");
}

function setWins(m: FeedMatch): [number, number] {
  return m.jokgu_sets.reduce<[number, number]>(
    ([a, b], s) => (s.side1 > s.side2 ? [a + 1, b] : s.side2 > s.side1 ? [a, b + 1] : [a, b]),
    [0, 0],
  );
}

function mySide(m: FeedMatch, me: string) {
  return m.match_participants.find((p) => p.user_id === me)?.side ?? null;
}

export function teamLabel(side: number, t: Translate) {
  return t("record.team", { symbol: SYMBOLS[side] ?? "", n: side });
}

export function hoursLeft(iso: string | null, now: number): number | null {
  if (!iso) return null;
  const ms = new Date(iso).getTime() - now;
  return ms <= 0 ? 0 : Math.ceil(ms / (1000 * 60 * 60));
}

/** "−9.4" · "+12.4" (목업은 빼기 기호 U+2212) */
export function formatDelta(delta: number, locale: string) {
  const abs = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(Math.abs(delta));
  return `${delta < 0 ? "−" : "+"}${abs}`;
}

export function buildPendingCard(m: FeedMatch, ctx: Ctx): PendingCard {
  const { t } = ctx;
  const when = whenLabel(m.played_at, ctx);
  const enteredBy = nameOf(m.entered_by, ctx);
  if (m.sport === "golf") {
    const round = m.golf_rounds;
    const scores = [...m.golf_scores]
      .sort((a, b) => a.gross - b.gross)
      .map((s) =>
        t("record.golfScore", {
          name: s.user_id === ctx.me ? t("record.me") : nameOf(s.user_id, ctx),
          gross: s.gross,
        }),
      )
      .join(" · ");
    return {
      id: m.id,
      header: t("record.header.golf", {
        kind: t(`record.roundKind.${round?.round_kind ?? "screen"}`),
        when,
        name: enteredBy,
      }),
      golf: {
        title: round
          ? t("record.golfTitle", { course: round.course_name, holes: round.holes, par: round.par })
          : t("record.golfRow"),
        scores,
      },
    };
  }
  const side = mySide(m, ctx.me);
  const [w1, w2] = setWins(m);
  const sideOf = (n: number): JokguSide => ({
    label: side === n ? t("record.mine", { team: teamLabel(n, t) }) : teamLabel(n, t),
    mine: side === n,
  });
  return {
    id: m.id,
    header: t("record.header.jokgu", { when, name: enteredBy }),
    jokgu: {
      left: sideOf(1),
      right: sideOf(2),
      score: `${w1} : ${w2}`,
      sets: m.jokgu_sets.length
        ? t("record.sets", {
            list: [...m.jokgu_sets]
              .sort((a, b) => a.set_no - b.set_no)
              .map((s) => `${s.side1}:${s.side2}`)
              .join(" · "),
          })
        : "",
    },
  };
}

export function buildRecentRow(m: FeedMatch, delta: number | undefined, ctx: Ctx): RecentRow {
  const { t } = ctx;
  const side = mySide(m, ctx.me);
  let title: string;
  if (m.sport === "golf") {
    const course = m.golf_rounds?.course_name ?? t("record.golfRow");
    const mine = m.golf_scores.find((s) => s.user_id === ctx.me);
    title = mine
      ? t("record.golfMine", { gross: mine.gross, course })
      : t("record.golfOthers", { course, count: m.golf_scores.length });
  } else {
    const [w1, w2] = setWins(m);
    if (side === 1 || side === 2) {
      const [mineW, otherW] = side === 1 ? [w1, w2] : [w2, w1];
      title = t(mineW > otherW ? "record.win" : "record.loss", {
        score: `${mineW}:${otherW}`,
        team: t("record.teamPlain", { n: side }),
      });
    } else {
      title = t("record.jokguOthers", {
        left: teamLabel(1, t),
        right: teamLabel(2, t),
        score: `${w1} : ${w2}`,
      });
    }
  }

  if (m.status === "pending") {
    const hours = hoursLeft(m.auto_confirm_at, ctx.now);
    return {
      id: m.id,
      title,
      tone: "waiting",
      meta: hours == null ? t("record.waitingNoAuto") : t("record.waiting", { hours }),
    };
  }
  if (m.status === "disputed")
    return { id: m.id, title, tone: "disputed", meta: t("record.disputed") };
  return {
    id: m.id,
    title,
    tone: "confirmed",
    meta:
      delta == null
        ? t("record.confirmed")
        : t("record.confirmedDelta", { delta: formatDelta(delta, ctx.locale) }),
  };
}
