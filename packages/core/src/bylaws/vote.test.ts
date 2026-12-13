import { describe, expect, it } from "vitest";

import { tallyBylawVote } from "./vote.js";

describe("tallyBylawVote (T-065, TC-DB-BY-02·03)", () => {
  it("찬성 60%·기준 50%·정족수 충족이면 가결이다", () => {
    const r = tallyBylawVote({
      memberCount: 5,
      yesCount: 3,
      noCount: 2,
      passRatio: 0.5,
      quorumRatio: 0.5,
    });
    expect(r.voted).toBe(5);
    expect(r.turnout).toBe(1);
    expect(r.yesRatio).toBe(0.6);
    expect(r.quorumMet).toBe(true);
    expect(r.passed).toBe(true);
  });

  it("정족수 미달이면 부결이다", () => {
    const r = tallyBylawVote({
      memberCount: 10,
      yesCount: 2,
      noCount: 0,
      passRatio: 0.5,
      quorumRatio: 0.5,
    });
    expect(r.turnout).toBe(0.2);
    expect(r.quorumMet).toBe(false);
    expect(r.passed).toBe(false);
  });

  it("회원이 없으면 투표율은 0이고 부결이다", () => {
    const r = tallyBylawVote({
      memberCount: 0,
      yesCount: 0,
      noCount: 0,
      passRatio: 0.5,
      quorumRatio: 0,
    });
    expect(r.turnout).toBe(0);
    expect(r.passed).toBe(false);
  });

  it("표가 없으면 부결이다", () => {
    const r = tallyBylawVote({
      memberCount: 4,
      yesCount: 0,
      noCount: 0,
      passRatio: 0.5,
      quorumRatio: 0,
    });
    expect(r.voted).toBe(0);
    expect(r.passed).toBe(false);
  });

  it("찬성 비율이 의결 기준과 같으면 가결이다", () => {
    const r = tallyBylawVote({
      memberCount: 4,
      yesCount: 1,
      noCount: 1,
      passRatio: 0.5,
      quorumRatio: 0,
    });
    expect(r.yesRatio).toBe(0.5);
    expect(r.passed).toBe(true);
  });

  it("찬성이 기준 미만이면 부결이다", () => {
    const r = tallyBylawVote({
      memberCount: 5,
      yesCount: 1,
      noCount: 2,
      passRatio: 0.5,
      quorumRatio: 0,
    });
    expect(r.yesRatio).toBeCloseTo(1 / 3);
    expect(r.passed).toBe(false);
  });
});
