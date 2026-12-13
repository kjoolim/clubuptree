import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import { setLocale } from "../../../lib/i18n";
import { ThemeProvider } from "../../../ui/theme";
import { useClubStore } from "../../club/clubStore";
import type { LeaderboardRow } from "../api";
import { RankScreen } from "../screens/RankScreen";

const CLUB = "c1111111-1111-4111-8111-111111111111";
const ME = "a5555555-5555-4555-8555-555555555555";
const mockBoard = jest.fn();
const mockSeasons = jest.fn();
const mockPush = jest.fn();

jest.mock("expo-router", () => ({
  router: { push: (...args: unknown[]) => mockPush(...args) },
}));

jest.mock("../../../lib/auth/AuthContext", () => ({
  useAuth: () => ({ user: { id: "a5555555-5555-4555-8555-555555555555" } }),
}));

jest.mock("../api", () => ({
  getLeaderboard: (...args: unknown[]) => mockBoard(...args),
  listSeasons: (...args: unknown[]) => mockSeasons(...args),
}));

function row(id: string, patch: Partial<LeaderboardRow>): LeaderboardRow {
  return {
    rank: null,
    user: { id, nickname: null },
    value: 0,
    games: 0,
    provisional: false,
    delta_30d: 0,
    ...patch,
  };
}

const BOARD: LeaderboardRow[] = [
  row("a1111111-1111-4111-8111-111111111111", {
    rank: 1,
    user: { id: "a1111111-1111-4111-8111-111111111111", nickname: "박정훈" },
    value: 1642,
    games: 24,
    wins: 18,
    delta_30d: 8.1,
  }),
  row("a2222222-2222-4222-8222-222222222222", {
    rank: 2,
    user: { id: "a2222222-2222-4222-8222-222222222222", nickname: "이성민" },
    value: 1618,
    games: 22,
    delta_30d: -3.2,
  }),
  row(ME, {
    rank: 5,
    user: { id: ME, nickname: "민수" },
    value: 1532,
    games: 21,
    wins: 14,
    delta_30d: 12.4,
  }),
  row("a7777777-7777-4777-8777-777777777777", {
    user: { id: "a7777777-7777-4777-8777-777777777777", nickname: "오준서" },
    value: 1500,
    games: 3,
    provisional: true,
  }),
];

function renderScreen(sport: "jokgu" | "golf" = "jokgu") {
  useClubStore.setState({
    activeClubId: CLUB,
    clubs: [{ id: CLUB, name: "위시티 족구", sport, role: "member", level: 12 }],
  });
  return render(
    <ThemeProvider>
      <RankScreen />
    </ThemeProvider>,
  );
}

describe("SCR-301 RankScreen (목업 Ranking)", () => {
  beforeAll(async () => {
    await setLocale("ko");
  });

  beforeEach(() => {
    mockBoard.mockReset().mockResolvedValue(BOARD);
    mockSeasons
      .mockReset()
      .mockResolvedValue([
        { id: "a9999999-9999-4999-8999-999999999999", name: "2026 하반기 시즌", closed_at: null },
      ]);
    mockPush.mockReset();
  });

  it("시즌이 먼저 골라져 있고, 내 순위 카드에 순위·점수·30일 변동·경기 수", async () => {
    await renderScreen();
    expect(
      await screen.findByRole("button", {
        name: "내 순위, 5위 · 1,532, ▲ 12.4 최근 30일 · 21경기 14승",
      }),
    ).toBeTruthy();
    expect(screen.getByText("족구 랭킹")).toBeTruthy();
    expect(screen.getByRole("tab", { name: "2026 하반기 시즌", selected: true })).toBeTruthy();
    expect(mockBoard).toHaveBeenCalledWith(CLUB, {
      seasonId: "a9999999-9999-4999-8999-999999999999",
      metric: "elo",
    });
  });

  it("순위 목록: 1위 강조·나 표시·변동, 배치 중은 – ", async () => {
    await renderScreen();
    expect(
      await screen.findByRole("button", { name: "1위, 박정훈, 24경기 · 18승, 1,642, ▲ 8.1" }),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "2위, 이성민, 22경기, 1,618, ▼ 3.2" })).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "5위, 나 (민수), 21경기 · 14승, 1,532, ▲ 12.4" }),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "오준서, 배치 중 · 3/10경기" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: /^1위, 박정훈/ }));
    expect(mockPush).toHaveBeenCalledWith("/rank/member/a1111111-1111-4111-8111-111111111111");
  });

  it("전체 기간으로 바꾸면 시즌 없이 다시 불러온다", async () => {
    await renderScreen();
    await screen.findByRole("button", { name: /^1위, 박정훈/ });
    await fireEvent.press(screen.getByRole("tab", { name: "전체 기간" }));
    await waitFor(() =>
      expect(mockBoard).toHaveBeenLastCalledWith(CLUB, { seasonId: null, metric: "elo" }),
    );
  });

  it("내가 배치 중이면 몇 경기 남았는지 알려 준다", async () => {
    mockBoard.mockResolvedValue([
      row(ME, { user: { id: ME, nickname: "민수" }, games: 3, provisional: true }),
    ]);
    await renderScreen();
    expect(
      await screen.findByRole("button", {
        name: "내 순위, 배치 중 · 3/10경기, 7경기를 더 하면 순위가 생겨요",
      }),
    ).toBeTruthy();
  });

  it("골프는 스크린·필드 핸디 세그먼트, 핸디 변동은 내려가면 좋아진 것", async () => {
    mockBoard.mockResolvedValue([
      row(ME, {
        rank: 1,
        user: { id: ME, nickname: "민수" },
        value: 12.4,
        games: 6,
        delta_30d: -1.2,
      }),
    ]);
    await renderScreen("golf");
    expect(await screen.findByText("골프 랭킹")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "1위, 나 (민수), 6라운드, 12.4, ▼ 1.2" }),
    ).toBeTruthy();
    await fireEvent.press(screen.getByRole("tab", { name: "필드" }));
    await waitFor(() =>
      expect(mockBoard).toHaveBeenLastCalledWith(CLUB, {
        seasonId: "a9999999-9999-4999-8999-999999999999",
        metric: "handicap_field",
      }),
    );
  });

  it("골프 기본 탭은 기록이 더 많은 쪽(필드)으로 연다", async () => {
    mockBoard.mockImplementation((_club: string, opts?: { metric?: string }) => {
      if (opts?.metric === "handicap_field") {
        return Promise.resolve([
          row(ME, {
            rank: 1,
            user: { id: ME, nickname: "민수" },
            value: 10.2,
            games: 12,
            delta_30d: -0.5,
          }),
        ]);
      }
      return Promise.resolve([
        row(ME, {
          rank: 1,
          user: { id: ME, nickname: "민수" },
          value: 14.1,
          games: 2,
          delta_30d: 0.1,
        }),
      ]);
    });
    await renderScreen("golf");
    expect(await screen.findByText("골프 랭킹")).toBeTruthy();
    expect(screen.getByRole("tab", { name: "필드", selected: true })).toBeTruthy();
    await waitFor(() =>
      expect(mockBoard).toHaveBeenCalledWith(
        CLUB,
        expect.objectContaining({ metric: "handicap_field" }),
      ),
    );
  });

  it("시즌이 없으면 전체 기간, 랭킹이 없으면 빈 상태", async () => {
    mockSeasons.mockResolvedValue([]);
    mockBoard.mockResolvedValue([]);
    await renderScreen();
    expect(await screen.findByText("아직 랭킹이 없어요")).toBeTruthy();
    expect(mockBoard).toHaveBeenCalledWith(CLUB, { seasonId: null, metric: "elo" });
  });

  it("계산 방식 링크", async () => {
    await renderScreen();
    await fireEvent.press(
      await screen.findByRole("link", { name: "실력 점수는 어떻게 계산되나요?" }),
    );
    expect(mockPush).toHaveBeenCalledWith("/rank/how-it-works");
  });
});
