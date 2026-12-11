import { fireEvent, render, screen } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { setLocale } from "../../../lib/i18n";
import { ThemeProvider } from "../../../ui/theme";
import { useClubStore } from "../../club/clubStore";
import { TournamentStandingsScreen } from "../screens/TournamentStandingsScreen";

const CLUB = "c1111111-1111-4111-8111-111111111111";
const mockStandings = jest.fn();
const mockAwards = jest.fn();
const mockShareText = jest.fn();

jest.mock("expo-router", () => ({
  router: { back: jest.fn(), canGoBack: () => true, replace: jest.fn() },
  useLocalSearchParams: () => ({ id: "e1111111-1111-4111-8111-111111111111" }),
}));

jest.mock("../../events/rsvpApi", () => ({
  getEventDetail: () =>
    Promise.resolve({
      event: {
        id: "e1111111-1111-4111-8111-111111111111",
        club_id: "c1111111-1111-4111-8111-111111111111",
        title: "11월 월례회",
        starts_at: "2026-11-15T23:00:00.000Z",
        kind: "tournament",
      },
      going: [],
    }),
}));

jest.mock("../api", () => ({
  getTournamentStandings: (...args: unknown[]) => mockStandings(...args),
}));

jest.mock("../../awards/api", () => ({
  listEventAwards: (...args: unknown[]) => mockAwards(...args),
}));

jest.mock("../../../lib/platform/shareImage", () => ({
  canRenderCardImage: true,
  shareCardImage: jest.fn(),
  saveCardImage: jest.fn(),
  shareText: (...args: unknown[]) => mockShareText(...args),
}));

jest.mock("../../../lib/datetime", () => ({
  ...jest.requireActual("../../../lib/datetime"),
  deviceTimeZone: () => "Asia/Seoul",
}));

const rows = [
  {
    rank: 1,
    user_id: "b1111111-1111-4111-8111-111111111111",
    name: "박정훈",
    gross: 78,
    handicap: 4,
    handicap_metric: "handicap_field",
    net: 74,
  },
  {
    rank: 2,
    user_id: "b2222222-2222-4222-8222-222222222222",
    name: "이성민",
    gross: 85,
    handicap: 12,
    handicap_metric: "handicap_field",
    net: 73,
  },
];

async function renderScreen() {
  return await render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <ThemeProvider>
        <TournamentStandingsScreen />
      </ThemeProvider>
    </SafeAreaProvider>,
  );
}

describe("SCR-208 월례회 순위 (T-044a)", () => {
  beforeAll(async () => {
    await setLocale("ko");
  });

  beforeEach(() => {
    jest.clearAllMocks();
    useClubStore.setState({
      activeClubId: CLUB,
      clubs: [{ id: CLUB, name: "위시티 자이 굿샷", sport: "golf", role: "member", level: 1 }],
    });
    mockStandings.mockResolvedValue(rows);
    mockAwards.mockResolvedValue([
      {
        award_type_id: "a1111111-1111-4111-8111-111111111111",
        award_name: "메달리스트",
        user_id: rows[0]!.user_id,
        user_name: "박정훈",
        prize: "트로피",
      },
    ]);
    mockShareText.mockResolvedValue("copied");
  });

  it("목업 Ranking처럼 순위 목록을 보이고, 확정된 시상과 공유 버튼이 있다", async () => {
    await renderScreen();
    expect(await screen.findByText("11월 월례회 · 11월 16일 (월)")).toBeTruthy();
    expect(screen.getByLabelText("1위 박정훈, 78타, 네트 74")).toBeTruthy();
    expect(screen.getByLabelText("2위 이성민, 85타, 네트 73")).toBeTruthy();
    expect(screen.getByRole("header", { name: "시상" })).toBeTruthy();
    expect(screen.getByLabelText("메달리스트: 박정훈 (트로피)")).toBeTruthy();
    expect(screen.getByRole("button", { name: "이미지로 공유" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "이미지 저장" })).toBeTruthy();
  });

  it("네트로 바꾸면 적용 핸디 근거를 보이고, 글 공유에 네트 순위가 담긴다", async () => {
    mockStandings.mockImplementation((_id: string, mode: string) =>
      Promise.resolve(
        mode === "net"
          ? [
              { ...rows[1]!, rank: 1 },
              { ...rows[0]!, rank: 2 },
            ]
          : rows,
      ),
    );
    await renderScreen();
    await screen.findByLabelText("1위 박정훈, 78타, 네트 74");
    await fireEvent.press(screen.getByRole("tab", { name: "네트" }));
    expect(
      await screen.findByLabelText("1위 이성민, 73타, 그로스 85 · 핸디 12 (필드 핸디)"),
    ).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "글로 공유" }));
    const text = mockShareText.mock.calls[0][1] as string;
    expect(text).toContain("[위시티 자이 굿샷] 11월 월례회 결과");
    expect(text).toContain("네트 순위\n1. 이성민 73 · 그로스 85 · 핸디 12 (필드 핸디)");
    expect(text).toContain("시상\n메달리스트: 박정훈 (트로피)");
  });

  it("확정된 스코어가 없으면 빈 안내만 보이고 공유 버튼은 없다", async () => {
    mockStandings.mockResolvedValue([]);
    mockAwards.mockResolvedValue([]);
    await renderScreen();
    expect(await screen.findByText("확정된 스코어가 없어요")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "글로 공유" })).toBeNull();
  });
});
