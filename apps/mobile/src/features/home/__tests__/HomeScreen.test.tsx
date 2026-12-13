import { render, screen } from "@testing-library/react-native";

import { setLocale } from "../../../lib/i18n";
import { ThemeProvider } from "../../../ui/theme";
import { useClubStore } from "../../club/clubStore";
import { HomeScreen } from "../screens/HomeScreen";

const CLUB = "c1111111-1111-4111-8111-111111111111";
const mockPinned = jest.fn();
const mockBlockOrder = jest.fn();

jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));

jest.mock("../../../lib/auth/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u1111111-1111-4111-8111-111111111111" } }),
}));

jest.mock("../../notices/api", () => ({
  listPinnedNotices: (...args: unknown[]) => mockPinned(...args),
}));

jest.mock("../../rank/api", () => ({
  getLeaderboard: () => Promise.resolve([]),
  listSeasons: () => Promise.resolve([]),
  getMemberStats: () =>
    Promise.resolve({
      rating_series: [],
      recent: [],
      stats: { games: 0, wins: 0, losses: 0, win_rate: 0 },
      head_to_head: [],
    }),
}));

jest.mock("../api", () => ({
  getHomeBlockOrder: (...args: unknown[]) => mockBlockOrder(...args),
  getClubCoverInfo: () =>
    Promise.resolve({
      name: "위시티 족구",
      theme_color: "#1f5c45",
      intro: null,
      founded_on: null,
      club_level: 1,
      memberCount: 10,
    }),
  getPublishedCustomText: () => Promise.resolve(null),
}));

jest.mock("../components/NextEventCard", () => ({ NextEventCard: () => null }));
jest.mock("../components/SetupCard", () => ({ SetupCard: () => null }));
jest.mock("../components/MyStatsCards", () => ({ MyStatsCards: () => null }));
jest.mock("../components/GalleryCard", () => ({ GalleryCard: () => null }));
jest.mock("../components/DuesStatusCard", () => ({ DuesStatusCard: () => null }));

async function renderHome() {
  await render(
    <ThemeProvider>
      <HomeScreen />
    </ThemeProvider>,
  );
}

describe("SCR-101 홈 pinned_notice 블록 (02_IA §5)", () => {
  beforeAll(async () => {
    await setLocale("ko");
  });

  beforeEach(() => {
    mockPinned.mockReset();
    mockBlockOrder
      .mockReset()
      .mockResolvedValue(["next_event", "pinned_notice", "ranking_top3"]);
    useClubStore.setState({
      activeClubId: CLUB,
      clubs: [{ id: CLUB, name: "위시티 족구", sport: "jokgu", role: "member", level: 1 }],
    });
  });

  it("고정 공지가 있으면 브라스 배지 카드를 보여준다", async () => {
    mockPinned.mockResolvedValue([{ id: "n1", title: "목요 정기전 장소 변경", read_count: 3 }]);
    await renderHome();
    expect(await screen.findByRole("header", { name: "고정 공지" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "목요 정기전 장소 변경" })).toBeTruthy();
    expect(screen.getByLabelText("공지")).toBeTruthy();
  });

  it("고정 공지가 없으면 블록째 숨긴다", async () => {
    mockPinned.mockResolvedValue([]);
    await renderHome();
    expect(await screen.findByRole("header", { name: "이번 시즌 Top 3" })).toBeTruthy();
    expect(mockPinned).toHaveBeenCalledWith(CLUB);
    expect(screen.queryByRole("header", { name: "고정 공지" })).toBeNull();
    expect(screen.queryByText("고정된 공지가 없어요")).toBeNull();
    expect(screen.queryByLabelText("공지")).toBeNull();
  });

  it("불러오지 못해도 빈 블록을 남기지 않는다", async () => {
    mockPinned.mockRejectedValue(new Error("x"));
    await renderHome();
    await screen.findByRole("header", { name: "이번 시즌 Top 3" });
    expect(screen.queryByRole("header", { name: "고정 공지" })).toBeNull();
  });

  it("ranking_first면 랭킹 블록이 고정 공지보다 앞에 온다", async () => {
    mockBlockOrder.mockResolvedValue(["ranking_top3", "next_event", "pinned_notice"]);
    mockPinned.mockResolvedValue([{ id: "n1", title: "공지 제목", read_count: 1 }]);
    await renderHome();
    await screen.findByRole("header", { name: "이번 시즌 Top 3" });
    const headers = screen.getAllByRole("header").map((n) => n.props.accessibilityLabel ?? n.props.children);
    expect(headers.indexOf("이번 시즌 Top 3")).toBeLessThan(headers.indexOf("고정 공지"));
  });
});
