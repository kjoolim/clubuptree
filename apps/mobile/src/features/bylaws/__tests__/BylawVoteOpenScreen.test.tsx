import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { setLocale } from "../../../lib/i18n";
import { ThemeProvider } from "../../../ui/theme";
import { useClubStore } from "../../club/clubStore";
import { BylawVoteOpenScreen } from "../screens/BylawVoteOpenScreen";

const CLUB = "c1111111-1111-4111-8111-111111111111";
const VERSION = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1";
const VOTE = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";

const mockOpen = jest.fn();
const mockVersions = jest.fn();
const mockVotes = jest.fn();
const mockReplace = jest.fn();

jest.mock("expo-router", () => ({
  router: {
    push: jest.fn(),
    back: jest.fn(),
    canGoBack: () => true,
    replace: (...args: unknown[]) => mockReplace(...args),
  },
}));

jest.mock("../api", () => ({
  listBylawVersions: (...args: unknown[]) => mockVersions(...args),
}));

jest.mock("../voteApi", () => ({
  listBylawVotes: (...args: unknown[]) => mockVotes(...args),
  openBylawVote: (...args: unknown[]) => mockOpen(...args),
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
          <BylawVoteOpenScreen />
        </ThemeProvider>
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
}

describe("SCR-418 BylawVoteOpenScreen (T-065)", () => {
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
    mockVersions.mockResolvedValue([
      { id: VERSION, version_no: 2, status: "draft", reason: "개정안", effective_at: null },
    ]);
    mockVotes.mockResolvedValue([]);
    mockOpen.mockResolvedValue(VOTE);
  });

  it("회원은 투표를 열 수 없다", async () => {
    useClubStore.setState({
      activeClubId: CLUB,
      clubs: [{ id: CLUB, name: "위시티 굿샷", sport: "golf", role: "member", level: 1 }],
    });
    await renderScreen();
    expect(await screen.findByText("운영진만 투표를 열 수 있어요")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "투표 열기" })).toBeNull();
  });

  it("개정안·마감·의결 기준을 고르고 투표를 연다", async () => {
    await renderScreen();
    expect(await screen.findByRole("header", { name: "회칙 투표 열기" })).toBeTruthy();
    expect(await screen.findByRole("button", { name: "2판" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "3일" }));
    await fireEvent.press(screen.getByRole("button", { name: "투표 열기" }));
    await waitFor(() => expect(mockOpen).toHaveBeenCalled());
    expect(mockOpen.mock.calls[0]?.[0]).toMatchObject({
      versionId: VERSION,
      passRatio: 0.5,
      quorumRatio: 0,
    });
    expect(mockReplace).toHaveBeenCalledWith(`/bylaws/vote/${VOTE}`);
  });
});
