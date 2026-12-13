import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { setLocale } from "../../../lib/i18n";
import { ThemeProvider } from "../../../ui/theme";
import { useClubStore } from "../../club/clubStore";
import { LocalRulesEditScreen } from "../screens/LocalRulesEditScreen";

const CLUB = "c1111111-1111-4111-8111-111111111111";
const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockList = jest.fn();
const mockTemplates = jest.fn();
const mockUpsert = jest.fn();
let mockParams: Record<string, string> = {};

jest.mock("expo-router", () => ({
  router: {
    push: (...args: unknown[]) => mockPush(...args),
    back: jest.fn(),
    canGoBack: () => true,
    replace: (...args: unknown[]) => mockReplace(...args),
  },
  useLocalSearchParams: () => mockParams,
}));

jest.mock("../api", () => ({
  listLocalRules: (...args: unknown[]) => mockList(...args),
  listLocalRuleTemplates: (...args: unknown[]) => mockTemplates(...args),
  getLocalRule: jest.fn(),
  searchRules: jest.fn(),
  upsertLocalRule: (...args: unknown[]) => mockUpsert(...args),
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
          <LocalRulesEditScreen />
        </ThemeProvider>
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
}

describe("SCR-413 LocalRulesEditScreen (T-062)", () => {
  beforeAll(async () => {
    await setLocale("ko");
  });

  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockParams = {};
    useClubStore.setState({
      activeClubId: CLUB,
      clubs: [{ id: CLUB, name: "위시티 자이 굿샷", sport: "golf", role: "owner", level: 1 }],
    });
    mockList.mockResolvedValue([
      {
        id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
        club_id: CLUB,
        template_id: null,
        title: "OB 나면 특설티에서 4타째",
        body: "월례회·필드",
        value: null,
        scope: ["field", "tournament"],
        related_article_id: null,
        is_active: true,
        version: 2,
        overrides_official: true,
        updated_at: "2025-11-03T01:00:00.000Z",
        updater_name: "박총무",
        related_title: null,
        related_ref_code: null,
      },
    ]);
    mockTemplates.mockResolvedValue([
      {
        id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1",
        sport: "golf",
        code: "concede_distance",
        title_key: "rules.templates.concedeDistance",
        value_schema: { type: "int", min: 0, max: 10, unit: "m" },
        affects_scoring: false,
      },
    ]);
  });

  it("목록과 템플릿에서 추가를 보여 준다", async () => {
    await renderScreen();
    expect(await screen.findByRole("header", { name: "우리 클럽 규칙" })).toBeTruthy();
    expect(await screen.findByRole("button", { name: "OB 나면 특설티에서 4타째" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "템플릿에서 추가" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "직접 쓰기" })).toBeTruthy();
  });

  it("템플릿에서 컨시드(OK) 거리를 고른다", async () => {
    await renderScreen();
    fireEvent.press(await screen.findByRole("button", { name: "템플릿에서 추가" }));
    fireEvent.press(await screen.findByRole("button", { name: "컨시드(OK) 거리" }));
    expect(mockPush).toHaveBeenCalledWith("/rules/local/edit?template=concede_distance");
  });

  it("일반 회원은 편집할 수 없다", async () => {
    useClubStore.setState({
      activeClubId: CLUB,
      clubs: [{ id: CLUB, name: "위시티 자이 굿샷", sport: "golf", role: "member", level: 1 }],
    });
    await renderScreen();
    expect(await screen.findByText("운영진만 우리 클럽 규칙을 바꿀 수 있어요")).toBeTruthy();
  });
});
