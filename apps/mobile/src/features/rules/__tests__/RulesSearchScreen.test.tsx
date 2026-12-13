import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { setLocale } from "../../../lib/i18n";
import { ThemeProvider } from "../../../ui/theme";
import { useClubStore } from "../../club/clubStore";
import { RulesSearchScreen } from "../screens/RulesSearchScreen";

const CLUB = "c1111111-1111-4111-8111-111111111111";
const mockSearch = jest.fn();
const mockPush = jest.fn();

jest.mock("expo-router", () => ({
  router: {
    push: (...args: unknown[]) => mockPush(...args),
    back: jest.fn(),
    canGoBack: () => true,
    replace: jest.fn(),
  },
  useLocalSearchParams: () => ({}),
}));

jest.mock("../api", () => ({
  searchRules: (...args: unknown[]) => mockSearch(...args),
}));

jest.mock("../recentSearches", () => ({
  loadRecentSearches: async () => [],
  pushRecentSearch: async (_club: string, q: string) => [q],
}));

async function renderScreen() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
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
          <RulesSearchScreen />
        </ThemeProvider>
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
}

describe("SCR-411 RulesSearchScreen (T-061)", () => {
  beforeAll(async () => {
    await setLocale("ko");
  });

  beforeEach(() => {
    jest.clearAllMocks();
    useClubStore.setState({
      activeClubId: CLUB,
      clubs: [{ id: CLUB, name: "위시티 자이 굿샷", sport: "golf", role: "member", level: 1 }],
    });
    mockSearch.mockResolvedValue([
      {
        id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
        source: "local",
        title: "OB 나면 특설티에서 4타째",
        snippet: "월례회·필드 라운드에서 OB가 나면",
        ref_code: "Rule 18.2",
        edition: null,
        overrides_official: true,
      },
      {
        id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2",
        source: "official",
        title: "아웃 오브 바운드(OB)",
        snippet: "흰 말뚝이나 흰 선 밖은 아웃 오브 바운드다.",
        ref_code: "Rule 18.2",
        edition: "2023",
        overrides_official: false,
      },
    ]);
  });

  it('TC-APP-RL-01: "오비"를 치면 동의어 안내와 우리 클럽·공식 결과가 보인다', async () => {
    await renderScreen();
    expect(screen.getByRole("header", { name: "규칙" })).toBeTruthy();
    expect(screen.getByLabelText("규칙 검색")).toBeTruthy();

    fireEvent.changeText(screen.getByLabelText("규칙 검색"), "오비");

    await waitFor(() => expect(mockSearch).toHaveBeenCalled(), { timeout: 2000 });
    expect(mockSearch).toHaveBeenCalledWith({
      clubId: CLUB,
      query: "오비",
      sport: "golf",
    });

    expect(
      await screen.findByLabelText("'오비'를 OB(아웃 오브 바운즈)로 찾았어요"),
    ).toBeTruthy();
    expect(await screen.findByRole("tab", { name: "전체 2" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "OB 나면 특설티에서 4타째" })).toBeTruthy();
    expect(screen.getByText("공식 규칙과 다르게 적용")).toBeTruthy();
    expect(screen.getByRole("button", { name: "아웃 오브 바운드(OB)" })).toBeTruthy();
  });

  it("우리 클럽 필터만 남긴다", async () => {
    await renderScreen();
    fireEvent.changeText(screen.getByLabelText("규칙 검색"), "오비");
    const localTab = await screen.findByRole("tab", { name: "우리 클럽 1" });
    fireEvent.press(localTab);
    await waitFor(() => {
      expect(screen.getByRole("tab", { name: "우리 클럽 1", selected: true })).toBeTruthy();
    });
    expect(screen.getByRole("button", { name: "OB 나면 특설티에서 4타째" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "아웃 오브 바운드(OB)" })).toBeNull();
  });
});
