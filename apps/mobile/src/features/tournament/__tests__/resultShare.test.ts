import { setLocale, t as translate } from "../../../lib/i18n";
import type { EventAward } from "../../awards/api";
import type { TournamentStandingRow } from "../api";
import {
  buildAwardsCardModel,
  buildAwardsShareText,
  buildResultCardModel,
  buildResultShareText,
  standingMeta,
} from "../resultShare";

const t = (key: string, opts?: Record<string, unknown>) => translate(key, opts ?? {});

const rows: TournamentStandingRow[] = [
  {
    rank: 1,
    user_id: "u1",
    name: "박정훈",
    gross: 78,
    handicap: 4.5,
    handicap_metric: "handicap_field",
    net: 74,
  },
  { rank: 2, user_id: "u2", name: "이성민", gross: 85, handicap: 12, net: 73 },
];

const awards: EventAward[] = [
  {
    award_type_id: "a1",
    award_name: "메달리스트",
    user_id: "u1",
    user_name: "박정훈",
    prize: "트로피",
  },
  { award_type_id: "a2", award_name: "롱기스트", user_id: "u2", user_name: "이성민", prize: null },
];

const base = {
  clubName: "위시티 자이 굿샷",
  title: "11월 월례회",
  dateLabel: "11월 16일 (일)",
  locale: "ko",
};

describe("월례회 결과·시상 공유 (T-044a, SCR-208·211)", () => {
  beforeAll(async () => {
    await setLocale("ko");
  });

  it("네트 보조 줄에 그로스·적용 핸디와 근거를 보여 준다", () => {
    expect(standingMeta(rows[0]!, "net", "ko", t)).toBe("그로스 78 · 핸디 4.5 (필드 핸디)");
    expect(standingMeta(rows[1]!, "net", "ko", t)).toBe("그로스 85 · 핸디 12");
    expect(standingMeta(rows[0]!, "gross", "ko", t)).toBe("네트 74");
  });

  it("결과 글은 머리말 → 순위 → 시상 순서다", () => {
    expect(buildResultShareText({ ...base, mode: "gross", rows, awards }, t)).toBe(
      [
        "[위시티 자이 굿샷] 11월 월례회 결과",
        "11월 16일 (일)",
        "",
        "그로스 순위",
        "1. 박정훈 78 · 네트 74",
        "2. 이성민 85 · 네트 73",
        "",
        "시상",
        "메달리스트: 박정훈 (트로피)",
        "롱기스트: 이성민",
      ].join("\n"),
    );
  });

  it("시상이 없으면 결과 글·카드에 시상 섹션을 넣지 않는다", () => {
    const text = buildResultShareText({ ...base, mode: "net", rows, awards: [] }, t);
    expect(text).toContain("네트 순위");
    expect(text).not.toContain("시상");
    const card = buildResultCardModel({ ...base, mode: "net", rows, awards: [] }, t);
    expect(card.sections).toHaveLength(1);
  });

  it("결과 카드: 1위만 강조, 시상 섹션은 순위 없이 수상자", () => {
    const card = buildResultCardModel({ ...base, mode: "net", rows, awards }, t);
    expect(card.title).toBe("11월 월례회 결과");
    expect(card.subtitle).toBe("11월 16일 (일) · 2명");
    expect(card.sections[0]!.heading).toBe("네트 순위");
    expect(card.sections[0]!.rows[0]).toMatchObject({ rank: "1", highlight: true, value: "74" });
    expect(card.sections[0]!.rows[1]).toMatchObject({ rank: "2", highlight: false, value: "73" });
    expect(card.sections[1]!.rows[0]).toEqual({
      name: "메달리스트",
      meta: "트로피",
      value: "박정훈",
    });
    expect(card.footer).toBe("클럽업트리");
  });

  it("시상 글·카드", () => {
    expect(buildAwardsShareText({ ...base, awards }, t)).toBe(
      [
        "[위시티 자이 굿샷] 11월 월례회 시상",
        "11월 16일 (일)",
        "",
        "메달리스트: 박정훈 (트로피)",
        "롱기스트: 이성민",
      ].join("\n"),
    );
    const card = buildAwardsCardModel({ ...base, awards }, t);
    expect(card.title).toBe("11월 월례회 시상");
    expect(card.sections[0]!.rows[1]).toEqual({
      name: "롱기스트",
      meta: undefined,
      value: "이성민",
    });
  });
});
