import { setLocale, t } from "../../../lib/i18n";
import {
  buildTeamCardModel,
  buildTeamPlayers,
  buildTeamRows,
  buildTeamsShareText,
  formatRating,
  teamSpread,
  teamSymbol,
  zoneAt,
} from "../teamsForm";

const tr = (key: string, opts?: Record<string, unknown>) => t(key, opts);

const going = [
  { user_id: "a", name: "이성민" },
  { user_id: "b", name: "박정훈" },
  { user_id: "c", name: "한지호" },
  { user_id: "d", name: "오준서" },
];
const ratings = {
  a: { value: 1618, provisional: false },
  b: { value: 1642, provisional: false },
  c: { value: 1400, provisional: true },
};

describe("족구 편짜기 계산 (T-033a, SCR-205)", () => {
  beforeAll(async () => {
    await setLocale("ko");
  });

  it("배치 중·기록 없음은 기록 있는 참가자 평균으로 채우고, 화면엔 점수를 숨긴다", () => {
    const players = buildTeamPlayers(going, ratings);
    const avg = (1618 + 1642 + 1400) / 3;
    expect(players.map((p) => p.shown)).toEqual([1618, 1642, null, null]);
    expect(players[2]!.rating).toBeCloseTo(avg);
    expect(players[3]!.rating).toBeCloseTo(avg);
  });

  it("팀 평균과 차이: 빈 팀은 평균 없음, 차이는 정수", () => {
    const players = buildTeamPlayers(going, ratings);
    const rows = buildTeamRows(players, { a: 1, b: 2, c: 2, d: null }, 3);
    expect(rows.map((r) => r.members.length)).toEqual([1, 2, 0]);
    expect(rows[0]!.average).toBe(1618);
    expect(rows[2]!.average).toBeNull();
    expect(teamSpread(rows)).toBe(Math.round(Math.abs(1618 - rows[1]!.average!)));
    expect(teamSpread(buildTeamRows(players, { a: 1 }, 2))).toBe(0);
  });

  it("팀 기호는 색이 아니라 ● ▲ ■ ◆ 순서", () => {
    expect([1, 2, 3, 4, 5].map(teamSymbol)).toEqual(["●", "▲", "■", "◆", "●"]);
  });

  it("실력 점수는 천 단위 구분", () => {
    expect(formatRating(1591.4, "ko")).toBe("1,591");
    expect(formatRating(1591.6, "en")).toBe("1,592");
  });

  it("카톡 공유 글에 팀별 명단과 평균, 차이가 들어간다", () => {
    const players = buildTeamPlayers(going, ratings);
    const rows = buildTeamRows(players, { a: 1, b: 2, c: 1, d: 2 }, 2);
    const text = buildTeamsShareText(
      {
        clubName: "위시티 족구",
        title: "목요 정기전",
        dateLabel: "12월 17일 (목)",
        rows,
        locale: "ko",
      },
      tr,
    );
    expect(text.split("\n")).toEqual([
      "[위시티 족구] 목요 정기전 편성",
      "12월 17일 (목)",
      "",
      `● 1팀 (평균 ${formatRating(rows[0]!.average!, "ko")})`,
      "이성민, 한지호",
      "",
      `▲ 2팀 (평균 ${formatRating(rows[1]!.average!, "ko")})`,
      "박정훈, 오준서",
      "",
      `팀 평균 차이 ${teamSpread(rows)}점`,
    ]);
  });

  it("빈 팀은 공유 글에 평균 없이 나온다", () => {
    const rows = buildTeamRows(buildTeamPlayers(going, ratings), { a: 1 }, 2);
    const text = buildTeamsShareText(
      { clubName: "C", title: "T", dateLabel: "D", rows, locale: "ko" },
      tr,
    );
    expect(text).toContain("\n▲ 2팀\n");
  });

  it("이미지 카드: 팀마다 칸, 확정 점수 또는 배치 중", () => {
    const rows = buildTeamRows(buildTeamPlayers(going, ratings), { a: 1, b: 2, c: 1, d: 2 }, 2);
    const model = buildTeamCardModel(
      {
        clubName: "위시티 족구",
        title: "목요 정기전",
        subtitle: "12월 17일 · 4명 · 2팀",
        rows,
        locale: "ko",
      },
      tr,
    );
    expect(model.title).toBe("목요 정기전 편성");
    expect(model.groups.map((g) => g.label)).toEqual(["● 1팀", "▲ 2팀"]);
    expect(model.groups[0]!.members).toEqual([
      { name: "이성민", handicap: "1,618", captain: false },
      { name: "한지호", handicap: "배치 중", captain: false },
    ]);
    expect(model.groups[1]!.meta).toMatch(/^평균 [\d,]+ · 2명$/);
    expect(model.footer).toBe(`팀 평균 차이 ${teamSpread(rows)}점 · 클럽업트리`);
  });

  it("빈 팀 카드는 평균 대신 –", () => {
    const rows = buildTeamRows(buildTeamPlayers(going, ratings), { a: 1 }, 2);
    const model = buildTeamCardModel(
      { clubName: "C", title: "T", subtitle: "S", rows, locale: "ko" },
      tr,
    );
    expect(model.groups[1]!.meta).toBe("평균 – · 0명");
  });

  it("놓은 좌표가 들어간 칸을 찾는다", () => {
    const zones = [
      { key: 1, x: 0, y: 0, width: 100, height: 50 },
      { key: 0, x: 0, y: 60, width: 100, height: 50 },
    ];
    expect(zoneAt(zones, 50, 25)).toBe(1);
    expect(zoneAt(zones, 50, 80)).toBe(0);
    expect(zoneAt(zones, 50, 55)).toBeNull();
    expect(zoneAt([], 1, 1)).toBeNull();
  });
});
