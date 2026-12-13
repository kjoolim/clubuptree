import {
  countBySource,
  filterHits,
  formatRuleUpdatedDay,
  prepareSynonymHint,
  scopeLabelKeys,
} from "../rulesView";
import type { RuleSearchHit } from "../api";

const hits: RuleSearchHit[] = [
  {
    id: "11111111-1111-4111-8111-111111111001",
    source: "local",
    title: "우리 클럽 오비",
    snippet: "특설티",
    ref_code: "Rule 18.2",
    edition: null,
    overrides_official: true,
  },
  {
    id: "11111111-1111-4111-8111-111111111002",
    source: "official",
    title: "아웃 오브 바운드(OB)",
    snippet: "흰 말뚝",
    ref_code: "Rule 18.2",
    edition: "2023",
    overrides_official: false,
  },
  {
    id: "11111111-1111-4111-8111-111111111003",
    source: "official",
    title: "잠정구",
    snippet: "미리 친다",
    ref_code: "Rule 18.3",
    edition: "2023",
    overrides_official: false,
  },
];

describe("rulesView (SCR-411)", () => {
  it('TC-APP-RL-01: "오비"는 동의어 안내용 canonical이 OB다', () => {
    expect(prepareSynonymHint("오비", "golf")).toEqual({ raw: "오비", canonical: "OB" });
    expect(prepareSynonymHint("멀리건", "golf")?.canonical).toBe("멀리건");
    expect(prepareSynonymHint("그냥검색", "golf")).toBeNull();
  });

  it("필터와 건수를 나눈다", () => {
    expect(countBySource(hits)).toEqual({ all: 3, local: 1, official: 2 });
    expect(filterHits(hits, "local")).toHaveLength(1);
    expect(filterHits(hits, "official")).toHaveLength(2);
    expect(filterHits(hits, "all")).toHaveLength(3);
  });

  it("적용 범위 키와 수정일을 만든다", () => {
    expect(scopeLabelKeys(["field", "tournament"])).toEqual([
      "rules.scope.field",
      "rules.scope.tournament",
    ]);
    expect(formatRuleUpdatedDay("2025-11-03T01:00:00.000Z", "ko", "Asia/Seoul")).toBe("11월 3일");
  });
});
