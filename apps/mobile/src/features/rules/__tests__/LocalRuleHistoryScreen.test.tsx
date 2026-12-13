import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { setLocale } from "../../../lib/i18n";
import { ThemeProvider } from "../../../ui/theme";
import { useClubStore } from "../../club/clubStore";
import { LocalRuleHistoryScreen } from "../screens/LocalRuleHistoryScreen";

const CLUB = "c1111111-1111-4111-8111-111111111111";
const RULE = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const mockAck = jest.fn();
const mockHistory = jest.fn();
const mockAcks = jest.fn();
const mockRules = jest.fn();
const mockMembers = jest.fn();
let mockParams: Record<string, string> = { ruleId: RULE };

jest.mock("expo-router", () => ({
  router: {
    push: jest.fn(),
    back: jest.fn(),
    canGoBack: () => true,
    replace: jest.fn(),
  },
  useLocalSearchParams: () => mockParams,
}));

jest.mock("../../../lib/auth/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u1111111-1111-4111-8111-111111111111" } }),
}));

jest.mock("../../club/membersApi", () => ({
  listClubMembers: (...args: unknown[]) => mockMembers(...args),
}));

jest.mock("../api", () => ({
  listLocalRuleHistory: (...args: unknown[]) => mockHistory(...args),
  listLocalRuleAcks: (...args: unknown[]) => mockAcks(...args),
  listLocalRules: (...args: unknown[]) => mockRules(...args),
  ackLocalRules: (...args: unknown[]) => mockAck(...args),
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
          <LocalRuleHistoryScreen />
        </ThemeProvider>
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
}

describe("SCR-414 LocalRuleHistoryScreen (T-062)", () => {
  beforeAll(async () => {
    await setLocale("ko");
  });

  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockParams = { ruleId: RULE };
    useClubStore.setState({
      activeClubId: CLUB,
      clubs: [{ id: CLUB, name: "위시티 자이 굿샷", sport: "golf", role: "owner", level: 1 }],
    });
    mockHistory.mockResolvedValue([
      {
        id: 2,
        rule_id: RULE,
        version: 2,
        snapshot: {
          title: "OB 나면 특설티에서 4타째",
          body: "월례회·필드 라운드에서 OB가 나면",
          value: null,
          scope: ["field", "tournament"],
          related_article_id: null,
          is_active: true,
          template_id: null,
        },
        changed_by: "u2",
        changed_at: "2025-11-03T01:00:00.000Z",
        rule_title: "OB 나면 특설티에서 4타째",
        changer_name: "박총무",
      },
      {
        id: 1,
        rule_id: RULE,
        version: 1,
        snapshot: {
          title: "OB 나면 특설티에서 4타째",
          body: "OB가 나면 그 자리에서 한 타 더하고 칩니다.",
          value: null,
          scope: ["field", "tournament"],
          related_article_id: null,
          is_active: true,
          template_id: null,
        },
        changed_by: "u2",
        changed_at: "2025-10-01T01:00:00.000Z",
        rule_title: "OB 나면 특설티에서 4타째",
        changer_name: "박총무",
      },
    ]);
    mockAcks.mockResolvedValue([]);
    mockRules.mockResolvedValue([]);
    mockMembers.mockResolvedValue([
      {
        user_id: "u1111111-1111-4111-8111-111111111111",
        role: "owner",
        level: 3,
        is_facilitator: false,
        name: "운영",
      },
      {
        user_id: "u2222222-2222-4222-8222-222222222222",
        role: "member",
        level: 1,
        is_facilitator: false,
        name: "회원2",
      },
      {
        user_id: "u3333333-3333-4333-8333-333333333333",
        role: "member",
        level: 1,
        is_facilitator: false,
        name: "회원3",
      },
      {
        user_id: "u4444444-4444-4444-8444-444444444444",
        role: "member",
        level: 1,
        is_facilitator: false,
        name: "회원4",
      },
    ]);
    mockAck.mockResolvedValue({ acked_version_at: "2026-06-01T00:00:00.000Z" });
  });

  it("바뀐 내용과 확인률·확인함을 보여 준다", async () => {
    await renderScreen();
    expect(await screen.findByRole("header", { name: "규칙이 바뀌었어요" })).toBeTruthy();
    expect(await screen.findByLabelText("0 / 4명이 확인했어요 · 0%")).toBeTruthy();
    expect(screen.getByText("바뀐 내용")).toBeTruthy();
    expect(screen.getByText(/이전/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "확인함" })).toBeTruthy();
    fireEvent.press(screen.getByRole("button", { name: "확인함" }));
    await waitFor(() => expect(mockAck).toHaveBeenCalledWith(CLUB));
  });
});
