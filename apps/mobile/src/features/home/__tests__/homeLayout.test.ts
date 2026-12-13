import { DEFAULT_HOME_BLOCKS, orderHomeBlocks } from "../homeLayout";

describe("orderHomeBlocks (FR-E03)", () => {
  it("ranking_first 템플릿 순서를 지킨다 (DB ranking_top → ranking_top3)", () => {
    expect(
      orderHomeBlocks([
        { key: "ranking_top", enabled: true, ord: 1, config: {} },
        { key: "next_event", enabled: true, ord: 2, config: {} },
        { key: "pinned_notice", enabled: true, ord: 3, config: {} },
      ]),
    ).toEqual(["ranking_top3", "next_event", "pinned_notice"]);
  });

  it("꺼진 블록은 빼고 켠 순서만 돌린다", () => {
    expect(
      orderHomeBlocks([
        { key: "activity_feed", enabled: true, ord: 1, config: {} },
        { key: "next_event", enabled: false, ord: 2, config: {} },
        { key: "pinned_notice", enabled: true, ord: 3, config: {} },
      ]),
    ).toEqual(["activity_feed", "pinned_notice"]);
  });

  it("모르는 키는 무시한다", () => {
    expect(
      orderHomeBlocks([
        { key: "unknown_block", enabled: true, ord: 1, config: {} },
        { key: "next_event", enabled: true, ord: 2, config: {} },
      ]),
    ).toEqual(["next_event"]);
  });

  it("rules_shortcut을 켠 순서를 지킨다 (T-061)", () => {
    expect(
      orderHomeBlocks([
        { key: "next_event", enabled: true, ord: 1, config: {} },
        { key: "rules_shortcut", enabled: true, ord: 2, config: {} },
        { key: "ranking_top", enabled: true, ord: 3, config: {} },
      ]),
    ).toEqual(["next_event", "rules_shortcut", "ranking_top3"]);
  });

  it("비정상이면 기본 순서", () => {
    expect(orderHomeBlocks(null)).toEqual(DEFAULT_HOME_BLOCKS);
    expect(orderHomeBlocks([])).toEqual(DEFAULT_HOME_BLOCKS);
  });
});
