import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { setLocale } from "../../../lib/i18n";
import { ThemeProvider } from "../../../ui/theme";
import { useClubStore } from "../../club/clubStore";
import { BylawVoteScreen } from "../screens/BylawVoteScreen";

const CLUB = "c1111111-1111-4111-8111-111111111111";
const VOTE = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const VERSION = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1";
const USER = "u1111111-1111-4111-8111-111111111111";

const mockCast = jest.fn();
const mockGetVote = jest.fn();
const mockBallots = jest.fn();
const mockResult = jest.fn();
const mockBylaw = jest.fn();

jest.mock("expo-router", () => ({
  router: { push: jest.fn(), back: jest.fn(), canGoBack: () => true, replace: jest.fn() },
  useLocalSearchParams: () => ({ id: VOTE }),
}));

jest.mock("../../../lib/auth/AuthContext", () => ({
  useAuth: () => ({ user: { id: USER } }),
}));

jest.mock("../api", () => ({
  getClubBylaw: (...args: unknown[]) => mockBylaw(...args),
}));

jest.mock("../voteApi", () => ({
  getBylawVote: (...args: unknown[]) => mockGetVote(...args),
  listBylawBallots: (...args: unknown[]) => mockBallots(...args),
  getBylawVoteResult: (...args: unknown[]) => mockResult(...args),
  castBylawBallot: (...args: unknown[]) => mockCast(...args),
}));

async function renderScreen() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  return render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <QueryClientProvider client={client}>
        <ThemeProvider>
          <BylawVoteScreen />
        </ThemeProvider>
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
}

describe("SCR-418 BylawVoteScreen (T-065)", () => {
  beforeAll(async () => {
    await setLocale("ko");
  });

  afterEach(() => cleanup());

  beforeEach(() => {
    jest.clearAllMocks();
    useClubStore.setState({
      activeClubId: CLUB,
      clubs: [{ id: CLUB, name: "위시티 굿샷", sport: "golf", role: "owner", level: 1 }],
    });
    mockGetVote.mockResolvedValue({
      id: VOTE,
      club_id: CLUB,
      proposal_version_id: VERSION,
      opens_at: "2026-06-01T00:00:00.000Z",
      closes_at: "2026-06-08T00:00:00.000Z",
      pass_ratio: 0.5,
      quorum_ratio: 0,
      status: "open",
      result: null,
    });
    mockBallots.mockResolvedValue([]);
    mockResult.mockResolvedValue({
      yes: 1,
      no: 0,
      voted: 1,
      members: 2,
      yes_ratio: 1,
      turnout: 0.5,
      pass_ratio: 0.5,
      quorum_ratio: 0,
      passed: true,
    });
    mockBylaw.mockResolvedValue({
      version: { id: VERSION, version_no: 2, status: "proposed" },
      articles: [
        { number: "제1조", title: "목적", body: "친목을 도모한다", chapter: "제1장 총칙" },
      ],
    });
  });

  it("개정안을 보고 찬성·반대를 고른다", async () => {
    await renderScreen();
    expect(await screen.findByRole("header", { name: "회칙 개정 투표" })).toBeTruthy();
    expect(await screen.findByText("목적")).toBeTruthy();
    expect(await screen.findByRole("text", { name: "투표 중" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "찬성" }));
    await waitFor(() => expect(mockCast).toHaveBeenCalledWith(VOTE, "yes"));
  });

  it("운영진에게 집계를 보여준다", async () => {
    mockBallots.mockResolvedValue([
      { vote_id: VOTE, user_id: USER, choice: "yes", cast_at: "2026-06-01T00:00:00.000Z" },
    ]);
    await renderScreen();
    expect(await screen.findByRole("text", { name: "찬성 1 · 반대 0 · 1/2명" })).toBeTruthy();
  });
});
