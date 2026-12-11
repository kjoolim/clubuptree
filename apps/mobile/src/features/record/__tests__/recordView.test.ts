import { setLocale, i18n } from "../../../lib/i18n";
import type { FeedMatch } from "../api";
import { buildPendingCard, buildRecentRow, formatDelta, hoursLeft } from "../recordView";

const ME = "a0000000-0000-4000-8000-000000000001";
const OTHER = "a0000000-0000-4000-8000-000000000002";
const THIRD = "a0000000-0000-4000-8000-000000000003";
const NOW = Date.parse("2026-12-10T09:00:00Z");

function ctx() {
  return {
    me: ME,
    names: { [ME]: "김운영", [OTHER]: "이성민", [THIRD]: "박정훈" },
    now: NOW,
    timeZone: "Asia/Seoul",
    locale: "ko",
    t: (key: string, opts?: Record<string, unknown>) => i18n.t(key, opts ?? {}),
  };
}

function jokgu(over: Partial<FeedMatch> = {}): FeedMatch {
  return {
    id: "d1111111-1111-4111-8111-111111111111",
    sport: "jokgu",
    status: "pending",
    played_at: "2026-12-10T07:10:00Z",
    entered_by: OTHER,
    auto_confirm_at: "2026-12-12T07:10:00Z",
    match_participants: [
      { user_id: OTHER, side: 1, result: null },
      { user_id: ME, side: 2, result: null },
    ],
    jokgu_sets: [
      { set_no: 2, side1: 13, side2: 15 },
      { set_no: 1, side1: 15, side2: 12 },
      { set_no: 3, side1: 15, side2: 9 },
    ],
    golf_rounds: null,
    golf_scores: [],
    ...over,
  };
}

function golf(over: Partial<FeedMatch> = {}): FeedMatch {
  return {
    ...jokgu(),
    sport: "golf",
    played_at: "2026-12-09T05:00:00Z",
    entered_by: THIRD,
    match_participants: [],
    jokgu_sets: [],
    golf_rounds: { round_kind: "screen", course_name: "골프존 식사점", holes: 18, par: 72 },
    golf_scores: [
      { user_id: THIRD, gross: 82 },
      { user_id: ME, gross: 78 },
    ],
    ...over,
  };
}

describe("SCR-201 recordView (T-035a)", () => {
  beforeAll(async () => {
    await setLocale("ko");
  });

  it("족구 확인 카드: 목업처럼 ● 1팀 2 : 1 ▲ 2팀 (나)와 세트 순서를 보여 준다", () => {
    const card = buildPendingCard(jokgu(), ctx());
    expect(card.header).toBe("족구 · 오늘 오후 4:10 · 입력 이성민");
    expect(card.jokgu).toEqual({
      left: { label: "● 1팀", mine: false },
      right: { label: "▲ 2팀 (나)", mine: true },
      score: "2 : 1",
      sets: "세트 15:12 · 13:15 · 15:9",
    });
  });

  it("세트가 없으면 세트 줄을 비운다", () => {
    expect(buildPendingCard(jokgu({ jokgu_sets: [] }), ctx()).jokgu?.sets).toBe("");
  });

  it("골프 확인 카드: 코스·홀·파와 타수 순 점수, 내 이름은 '나'", () => {
    const card = buildPendingCard(golf(), ctx());
    expect(card.header).toBe("골프 · 스크린 · 어제 오후 2:00 · 입력 박정훈");
    expect(card.golf).toEqual({
      title: "골프존 식사점 · 18홀 · 파 72",
      scores: "나 78 · 박정훈 82",
    });
  });

  it("골프 라운드 정보가 없고 모르는 회원이면 기본 문구로 대신한다", () => {
    const card = buildPendingCard(
      golf({
        played_at: "2026-12-01T05:00:00Z",
        golf_rounds: null,
        golf_scores: [{ user_id: "a0000000-0000-4000-8000-000000000009", gross: 90 }],
      }),
      ctx(),
    );
    expect(card.header).toMatch(/^골프 · 스크린 · 12월 1일/);
    expect(card.golf).toEqual({ title: "골프 라운드", scores: "알 수 없는 회원 90" });
  });

  it("대기 중인 내 경기: 진 경기는 '패'(빨강 없이)와 남은 시간을 보여 준다", () => {
    const row = buildRecentRow(jokgu(), undefined, ctx());
    expect(row).toMatchObject({ title: "패 1:2 · 2팀", tone: "waiting" });
    expect(row.meta).toBe("상대 확인을 기다리는 중 · 47시간 남음");
  });

  it("자동 확정 시각이 없으면 남은 시간을 빼고, 이긴 경기는 '승'", () => {
    const row = buildRecentRow(
      jokgu({
        auto_confirm_at: null,
        match_participants: [{ user_id: ME, side: 1, result: null }],
      }),
      undefined,
      ctx(),
    );
    expect(row).toEqual(
      expect.objectContaining({ title: "승 2:1 · 1팀", meta: "상대 확인을 기다리는 중" }),
    );
  });

  it("확정 경기는 실력 점수 변동을 빼기 기호로, 없으면 '확정됨'", () => {
    const confirmed = jokgu({ status: "confirmed" });
    expect(buildRecentRow(confirmed, -9.4, ctx())).toMatchObject({
      tone: "confirmed",
      meta: "확정 · 실력 점수 −9.4",
    });
    expect(buildRecentRow(confirmed, undefined, ctx()).meta).toBe("확정됨");
  });

  it("이의제기 경기와 내가 뛰지 않은 경기", () => {
    const row = buildRecentRow(
      jokgu({
        status: "disputed",
        match_participants: [{ user_id: OTHER, side: 1, result: null }],
      }),
      undefined,
      ctx(),
    );
    expect(row).toMatchObject({
      title: "● 1팀 2 : 1 ▲ 2팀",
      tone: "disputed",
      meta: "이의제기 중",
    });
  });

  it("골프 줄: 내 타수가 있으면 타수, 없으면 인원", () => {
    expect(buildRecentRow(golf({ status: "confirmed" }), undefined, ctx()).title).toBe(
      "78타 · 골프존 식사점",
    );
    expect(
      buildRecentRow(golf({ golf_scores: [{ user_id: THIRD, gross: 82 }] }), undefined, ctx())
        .title,
    ).toBe("골프존 식사점 · 1명");
  });

  it("hoursLeft·formatDelta", () => {
    expect(hoursLeft(null, NOW)).toBeNull();
    expect(hoursLeft("2026-12-10T08:00:00Z", NOW)).toBe(0);
    expect(hoursLeft("2026-12-10T09:30:00Z", NOW)).toBe(1);
    expect(formatDelta(12.44, "ko")).toBe("+12.4");
    expect(formatDelta(-3, "ko")).toBe("−3.0");
  });
});
