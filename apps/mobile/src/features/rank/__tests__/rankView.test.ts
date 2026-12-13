import type { LeaderboardRow } from "../api";
import {
  displayName,
  formatDelta,
  gamesLine,
  formatScore,
  provisionalMin,
  rowMeta,
} from "../rankView";

const t = (key: string, opts?: Record<string, unknown>) =>
  opts && Object.keys(opts).length ? `${key}:${JSON.stringify(opts)}` : key;

function row(patch: Partial<LeaderboardRow> = {}): LeaderboardRow {
  return {
    rank: 1,
    user: { id: "u1111111-1111-4111-8111-111111111111", nickname: "박정훈" },
    value: 1642.4,
    games: 24,
    provisional: false,
    delta_30d: 8.06,
    ...patch,
  };
}

describe("rankView (SCR-301, 목업 Ranking)", () => {
  it("점수는 천 단위 구분, 족구·배드민턴은 정수·골프 핸디는 소수 한 자리", () => {
    expect(formatScore(1642.4, "elo", "ko")).toBe("1,642");
    expect(formatScore(1642.4, "bm_doubles", "ko")).toBe("1,642");
    expect(formatScore(12.345, "handicap_screen", "ko")).toBe("12.3");
  });

  it("변동: ▲ 좋아짐은 success, ▼은 warning, 0은 – (리프레시 T-212)", () => {
    expect(formatDelta(8.06, "elo", "ko")).toEqual({ text: "▲ 8.1", tone: "success" });
    expect(formatDelta(-3.2, "elo", "ko")).toEqual({ text: "▼ 3.2", tone: "warning" });
    expect(formatDelta(0.01, "elo", "ko")).toEqual({ text: "–", tone: "muted" });
  });

  it("핸디캡은 내려가면 좋아진 것", () => {
    expect(formatDelta(-1.5, "handicap_field", "ko")).toEqual({ text: "▼ 1.5", tone: "success" });
    expect(formatDelta(0.7, "handicap_field", "ko")).toEqual({ text: "▲ 0.7", tone: "warning" });
  });

  it("보조 줄: 경기 수, 배치 중이면 채운 수/기준", () => {
    expect(rowMeta(row(), "elo", t)).toBe('rank.games:{"count":24}');
    expect(rowMeta(row({ games: 2 }), "handicap_screen", t)).toBe('rank.rounds:{"count":2}');
    expect(rowMeta(row({ provisional: true, games: 3 }), "elo", t)).toBe(
      'rank.provisional:{"n":3,"min":10}',
    );
    expect(rowMeta(row({ provisional: true, games: 1 }), "handicap_field", t)).toBe(
      'rank.provisionalGolf:{"n":1,"min":3}',
    );
    expect(provisionalMin("elo")).toBe(10);
    expect(provisionalMin("bm_doubles")).toBe(10);
    expect(rowMeta(row({ provisional: true, games: 4 }), "bm_doubles", t)).toBe(
      'rank.provisional:{"n":4,"min":10}',
    );
  });

  it("승수가 있으면 줄은 '24경기 · 18승', 카드는 '24경기 18승', 골프는 라운드만", () => {
    expect(rowMeta(row({ wins: 18 }), "elo", t)).toBe('rank.gamesWins:{"count":24,"wins":18}');
    expect(gamesLine(row({ wins: 18 }), "elo", t, "card")).toBe(
      'rank.gamesWinsCard:{"count":24,"wins":18}',
    );
    expect(rowMeta(row({ wins: 0 }), "elo", t)).toBe('rank.gamesWins:{"count":24,"wins":0}');
    expect(rowMeta(row({ wins: 7 }), "bm_doubles", t)).toBe(
      'rank.gamesWins:{"count":24,"wins":7}',
    );
    expect(rowMeta(row({ wins: null }), "handicap_screen", t)).toBe('rank.rounds:{"count":24}');
  });

  it("내 줄은 '나 (이름)'", () => {
    expect(displayName(row(), true, t)).toBe('rank.meName:{"name":"박정훈"}');
    expect(displayName(row({ user: { id: "x", nickname: null } }), false, t)).toBe(
      "rank.unknownName",
    );
  });
});
