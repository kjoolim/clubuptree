import {
  cellDisplayStrokes,
  cellLabel,
  golfRoundNeedsCoursePick,
  markTone,
  resolveDisplayHolePars,
  scorecardBlockTitle,
  scorecardPlayersForSegment,
  summaryLine,
} from "../scorecardView";

describe("SCR-204 scorecardView (T-213 · CLU-179)", () => {
  it("마크 톤을 분류한다", () => {
    expect(markTone("eagle_or_better")).toBe("eagle");
    expect(markTone("birdie")).toBe("birdie");
    expect(markTone("bogey")).toBe("bogey");
    expect(markTone("double_or_worse")).toBe("double");
    expect(markTone("par")).toBe("none");
    expect(markTone(null)).toBe("none");
  });

  it("셀 a11y는 기호+타수, 표시는 숫자만", () => {
    expect(cellLabel(3, "birdie")).toBe("○3");
    expect(cellLabel(2, "eagle_or_better")).toBe("○○2");
    expect(cellLabel(5, "bogey")).toBe("□5");
    expect(cellLabel(6, "double_or_worse")).toBe("□□6");
    expect(cellLabel(4, "par")).toBe("4");
    expect(cellDisplayStrokes(7)).toBe("7");
  });

  it("블록 제목은 코스명이 있으면 레이크 OUT, 없으면 기존 전반 (OUT)을 유지한다", () => {
    expect(scorecardBlockTitle("OUT", "레이크", "전반 (OUT)")).toBe("레이크 OUT");
    expect(scorecardBlockTitle("IN", "마운틴", "후반 (IN)")).toBe("마운틴 IN");
    expect(scorecardBlockTitle("OUT", null, "전반 (OUT)")).toBe("전반 (OUT)");
  });

  it("요약에 더블+를 포함한다", () => {
    const pars = [4, 4, 3, 5, 4, 4, 3, 4, 5];
    const scores = [3, 4, 3, 5, 4, 4, 3, 4, 7]; // birdie on 1, double on 9 (par 5)
    expect(summaryLine(scores, pars)).toEqual({
      birdies: 1,
      pars: 7,
      bogeys: 0,
      doubles: 1,
    });
  });

  it("필드 라운드에 코스 id가 없으면 코스 선택이 필요하다 (CLU-207)", () => {
    expect(
      golfRoundNeedsCoursePick({
        round_kind: "field",
        holes: 9,
        front_course_id: null,
        back_course_id: null,
      }),
    ).toBe(true);
    expect(
      golfRoundNeedsCoursePick({
        round_kind: "field",
        holes: 18,
        front_course_id: "3e4fe0c3-9488-46dd-bed9-6d2ac6ffa3bb",
        back_course_id: null,
      }),
    ).toBe(true);
    expect(
      golfRoundNeedsCoursePick({
        round_kind: "field",
        holes: 9,
        front_course_id: "3e4fe0c3-9488-46dd-bed9-6d2ac6ffa3bb",
      }),
    ).toBe(false);
    expect(
      golfRoundNeedsCoursePick({
        round_kind: "screen",
        holes: 18,
        front_course_id: null,
      }),
    ).toBe(false);
  });

  it("홀 파는 라운드 스냅샷을 코스 파보다 우선한다", () => {
    const snap = [4, 4, 3, 5, 4, 4, 3, 4, 6];
    const front = [4, 4, 4, 4, 4, 4, 4, 4, 4];
    expect(resolveDisplayHolePars(9, snap, front, null)).toEqual(snap);
    expect(resolveDisplayHolePars(9, null, front, null)).toEqual(front);
    expect(resolveDisplayHolePars(9, [4, 4], front, null)).toEqual(front);
  });

  it("세그먼트에 따라 내 스코어만 또는 같은 조 전체를 고른다", () => {
    const players = [
      { userId: "a", name: "나", holeScores: [4, 4, 4, 4, 4, 4, 4, 4, 4] },
      { userId: "b", name: "박", holeScores: [5, 5, 5, 5, 5, 5, 5, 5, 5] },
    ];
    expect(scorecardPlayersForSegment(players, "mine", "a")).toEqual([players[0]]);
    expect(scorecardPlayersForSegment(players, "group", "a")).toEqual(players);
    expect(scorecardPlayersForSegment(players, "mine", "z")).toEqual([players[0]]);
  });
});
