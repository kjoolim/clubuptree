import { formatBytes, formatDurationMs, usagePercent } from "../format";

describe("media format", () => {
  it("용량을 KB·MB·GB로 짧게 적는다", () => {
    expect(formatBytes(500)).toBe("500B");
    expect(formatBytes(2048)).toMatch(/KB$/);
    expect(formatBytes(5 * 1024 * 1024)).toMatch(/MB$/);
    expect(formatBytes(5 * 1024 * 1024 * 1024)).toMatch(/GB$/);
  });

  it("사용률을 0~100으로 계산한다", () => {
    expect(usagePercent(4_100_000_000, 0, 5_000_000_000)).toBe(82);
    expect(usagePercent(0, 0, 0)).toBe(0);
    expect(usagePercent(10, 0, 5)).toBe(100);
  });

  it("영상 길이를 m:ss로 적는다", () => {
    expect(formatDurationMs(48_000)).toBe("0:48");
    expect(formatDurationMs(125_000)).toBe("2:05");
  });
});
