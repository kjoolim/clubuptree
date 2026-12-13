import { preferredHandicapKind, totalGames } from "../preferredHandicapKind";

describe("preferredHandicapKind", () => {
  it("필드 기록이 더 많으면 필드를 고른다", () => {
    expect(preferredHandicapKind(3, 10)).toBe("field");
  });

  it("스크린이 같거나 더 많으면 스크린", () => {
    expect(preferredHandicapKind(5, 5)).toBe("screen");
    expect(preferredHandicapKind(8, 2)).toBe("screen");
    expect(preferredHandicapKind(0, 0)).toBe("screen");
  });

  it("totalGames는 양수만 합친다", () => {
    expect(totalGames([{ games: 2 }, { games: 0 }, { games: 3 }])).toBe(5);
  });
});
