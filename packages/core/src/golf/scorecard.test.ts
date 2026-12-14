import { describe, expect, it } from "vitest";

import {
  buildScorecard,
  combineHolePars,
  cumulativeVsPar,
  defaultHoleStroke,
  holeMark,
  holeMarkGlyph,
  strokeForQuickMark,
  summarizeHoleScores,
  validateHolePars,
  validateHoleScores,
} from "./scorecard.js";

const PAR72 = [4, 4, 3, 5, 4, 4, 3, 4, 5, 4, 4, 3, 5, 4, 4, 3, 4, 5] as const;
/** 파 온 스코어. 이후 이글·보기 등으로 고쳐 쓰므로 number[] */
const EVEN: number[] = [...PAR72];

describe("validateHoleScores", () => {
  it("없으면 허용", () => {
    expect(validateHoleScores(null, 18, 88)).toEqual({ ok: true });
    expect(validateHoleScores(undefined, 9, 40)).toEqual({ ok: true });
  });

  it("길이·범위·합계를 검사한다", () => {
    expect(validateHoleScores([4, 4, 4], 9, 36)).toEqual({ ok: false, reason: "length" });
    const nine = Array.from({ length: 9 }, () => 4);
    expect(validateHoleScores(nine, 9, 36)).toEqual({ ok: true });
    expect(validateHoleScores(nine, 9, 35)).toEqual({ ok: false, reason: "sum" });
    nine[0] = 0;
    expect(validateHoleScores(nine, 9, 32)).toEqual({ ok: false, reason: "stroke" });
    nine[0] = 16;
    expect(validateHoleScores(nine, 9, 48)).toEqual({ ok: false, reason: "stroke" });
  });
});

describe("validateHolePars", () => {
  it("없으면 파 미상으로 허용", () => {
    expect(validateHolePars(null, 9, 36)).toEqual({ ok: true });
  });

  it("길이·3|4|5|6·합계를 검사한다", () => {
    expect(validateHolePars([4, 4, 4], 9, 36)).toEqual({ ok: false, reason: "length" });
    const ok = [4, 4, 3, 5, 4, 4, 3, 4, 5];
    expect(validateHolePars(ok, 9, 36)).toEqual({ ok: true });
    expect(validateHolePars(ok, 9, 35)).toEqual({ ok: false, reason: "sum" });
    expect(validateHolePars([4, 4, 3, 5, 4, 4, 3, 4, 6], 9, 37)).toEqual({ ok: true });
    expect(validateHolePars([4, 4, 3, 5, 4, 4, 3, 4, 7], 9, 38)).toEqual({
      ok: false,
      reason: "value",
    });
  });
});

describe("holeMark · glyph", () => {
  it("파 대비로 마크를 분류한다", () => {
    expect(holeMark(2, 4)).toBe("eagle_or_better");
    expect(holeMark(3, 4)).toBe("birdie");
    expect(holeMark(4, 4)).toBe("par");
    expect(holeMark(5, 4)).toBe("bogey");
    expect(holeMark(6, 4)).toBe("double_or_worse");
    expect(holeMark(4, null)).toBeNull();
  });

  it("파6 홀도 상대값으로 마크한다", () => {
    expect(holeMark(4, 6)).toBe("eagle_or_better");
    expect(holeMark(5, 6)).toBe("birdie");
    expect(holeMark(6, 6)).toBe("par");
    expect(holeMark(7, 6)).toBe("bogey");
    expect(holeMark(8, 6)).toBe("double_or_worse");
    expect(defaultHoleStroke(6)).toBe(6);
  });

  it("색 없이도 구분되는 기호를 쓴다", () => {
    expect(holeMarkGlyph("eagle_or_better")).toBe("○○");
    expect(holeMarkGlyph("birdie")).toBe("○");
    expect(holeMarkGlyph("bogey")).toBe("□");
    expect(holeMarkGlyph("double_or_worse")).toBe("□□");
    expect(holeMarkGlyph("par")).toBe("");
    expect(holeMarkGlyph(null)).toBe("");
  });

  it("빠른 버튼은 파 기준으로 타수를 정한다", () => {
    expect(strokeForQuickMark(4, "birdie")).toBe(3);
    expect(strokeForQuickMark(4, "par")).toBe(4);
    expect(strokeForQuickMark(4, "bogey")).toBe(5);
    expect(strokeForQuickMark(4, "double")).toBe(6);
    expect(strokeForQuickMark(4, "plus3")).toBe(7);
    expect(strokeForQuickMark(3, "birdie")).toBe(2);
    expect(strokeForQuickMark(null, "par")).toBe(4);
    expect(strokeForQuickMark(3, "birdie")).toBe(2);
    // 파3 이글 빠른버튼은 버디 칸(파-1)으로만 — 클램프
    expect(strokeForQuickMark(3, "birdie")).toBe(2);
  });

  it("누적 오버파를 현재 홀까지 합산한다", () => {
    const pars = [4, 4, 3, 5];
    const scores = [5, 4, 2, 6]; // +1, 0, -1, +1
    expect(cumulativeVsPar(scores, pars, 0)).toBe(1);
    expect(cumulativeVsPar(scores, pars, 2)).toBe(0);
    expect(cumulativeVsPar(scores, pars, 3)).toBe(1);
    expect(cumulativeVsPar(scores, null, 3)).toBeNull();
  });
});

describe("buildScorecard", () => {
  it("18홀 OUT·IN·TOT와 파 대비를 계산한다", () => {
    const scores = [...EVEN];
    scores[0] = 3; // birdie on par 4
    scores[2] = 1; // eagle (홀인원) on par 3
    scores[3] = 6; // bogey on par 5
    scores[9] = 6; // double on par 4
    const card = buildScorecard(scores, PAR72);

    expect(card.out.label).toBe("OUT");
    expect(card.out.holes).toHaveLength(9);
    expect(card.in?.label).toBe("IN");
    expect(card.in?.holes).toHaveLength(9);
    expect(card.tot.strokes).toBe(scores.reduce((a, b) => a + b, 0));
    expect(card.tot.par).toBe(72);
    expect(card.tot.vsPar).toBe(card.tot.strokes - 72);

    expect(card.holes[0]!.mark).toBe("birdie");
    expect(card.holes[2]!.mark).toBe("eagle_or_better");
    expect(card.holes[3]!.mark).toBe("bogey");
    expect(card.holes[9]!.mark).toBe("double_or_worse");

    expect(card.out.strokes).toBe(scores.slice(0, 9).reduce((a, b) => a + b, 0));
    expect(card.in!.strokes).toBe(scores.slice(9).reduce((a, b) => a + b, 0));
  });

  it("9홀은 OUT만 있고 IN은 null", () => {
    const nine = [4, 4, 3, 5, 4, 4, 3, 4, 5];
    const card = buildScorecard(nine, nine);
    expect(card.out.holes).toHaveLength(9);
    expect(card.in).toBeNull();
    expect(card.tot.strokes).toBe(36);
    expect(card.tot.par).toBe(36);
    expect(card.tot.vsPar).toBe(0);
  });

  it("파 미상이면 vsPar·mark가 null", () => {
    const card = buildScorecard([5, 5, 5, 5, 5, 5, 5, 5, 5], null);
    expect(card.tot.par).toBeNull();
    expect(card.tot.vsPar).toBeNull();
    expect(card.holes.every((h) => h.mark === null && h.par === null)).toBe(true);
  });
});

describe("summarizeHoleScores", () => {
  it("버디·파·보기·더블+ 수를 센다 (이글은 버디에 포함)", () => {
    const scores = [...EVEN];
    scores[0] = 3; // birdie
    scores[2] = 1; // eagle → birdies
    scores[3] = 6; // bogey
    scores[9] = 6; // double on par 4
    // rest par → 14 pars
    const s = summarizeHoleScores(scores, PAR72);
    expect(s.birdies).toBe(2);
    expect(s.bogeys).toBe(1);
    expect(s.doubles).toBe(1);
    expect(s.pars).toBe(14);
  });

  it("파 미상이면 전부 0", () => {
    expect(summarizeHoleScores([4, 4, 4, 4, 4, 4, 4, 4, 4], null)).toEqual({
      birdies: 0,
      pars: 0,
      bogeys: 0,
      doubles: 0,
    });
  });
});

describe("defaultHoleStroke · combineHolePars", () => {
  it("기본 타수는 그 홀 파 또는 4", () => {
    expect(defaultHoleStroke(3)).toBe(3);
    expect(defaultHoleStroke(5)).toBe(5);
    expect(defaultHoleStroke(null)).toBe(4);
    expect(defaultHoleStroke(undefined)).toBe(4);
  });

  it("전반·후반 hole_pars를 이어 붙인다", () => {
    const front = [4, 4, 3, 5, 4, 4, 3, 4, 5];
    const back = [5, 4, 4, 3, 4, 4, 3, 5, 4];
    expect(combineHolePars(front, null, 9)).toEqual(front);
    expect(combineHolePars(front, back, 18)).toEqual([...front, ...back]);
    expect(combineHolePars(null, back, 18)).toBeNull();
    expect(combineHolePars(front, null, 18)).toBeNull();
  });
});
