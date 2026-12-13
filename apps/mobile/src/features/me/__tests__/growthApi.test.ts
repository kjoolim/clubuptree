import { xpProgress } from "../growthApi";

describe("xpProgress", () => {
  it("다음 레벨까지 비율과 남은 XP를 계산한다", () => {
    expect(xpProgress(100, 80, 180)).toEqual({ ratio: 0.2, remain: 80 });
  });

  it("최고 레벨이면 막대를 채우고 남은 XP는 없다", () => {
    expect(xpProgress(99999, 20000, null)).toEqual({ ratio: 1, remain: null });
  });

  it("이미 넘친 XP는 막대를 넘기지 않는다", () => {
    expect(xpProgress(200, 80, 180)).toEqual({ ratio: 1, remain: 0 });
  });

  it("구간이 없으면 최고 레벨과 같이 본다", () => {
    expect(xpProgress(10, 80, 80)).toEqual({ ratio: 1, remain: null });
  });
});
