import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { setLocale } from "../../../lib/i18n";
import { ThemeProvider } from "../../../ui/theme";
import { useClubStore } from "../../club/clubStore";
import { BylawConsentScreen } from "../screens/BylawConsentScreen";

const CLUB = "c1111111-1111-4111-8111-111111111111";
const VERSION = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1";
const USER = "u1111111-1111-4111-8111-111111111111";

const mockConsent = jest.fn();
const mockBylaw = jest.fn();
const mockConsents = jest.fn();
const mockMembers = jest.fn();

jest.mock("expo-router", () => ({
  router: { push: jest.fn(), back: jest.fn(), canGoBack: () => true, replace: jest.fn() },
}));

jest.mock("../../../lib/auth/AuthContext", () => ({
  useAuth: () => ({ user: { id: USER } }),
}));

jest.mock("../../club/membersApi", () => ({
  listClubMembers: (...args: unknown[]) => mockMembers(...args),
}));

jest.mock("../api", () => ({
  getClubBylaw: (...args: unknown[]) => mockBylaw(...args),
}));

jest.mock("../voteApi", () => ({
  listBylawConsents: (...args: unknown[]) => mockConsents(...args),
  consentBylaw: (...args: unknown[]) => mockConsent(...args),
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
          <BylawConsentScreen />
        </ThemeProvider>
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
}

describe("BylawConsentScreen (T-065, FR-F04)", () => {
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
    mockBylaw.mockResolvedValue({
      version: { id: VERSION, version_no: 2, status: "active" },
      articles: [{ number: "제1조", title: "목적", body: "친목", chapter: null }],
    });
    mockConsents.mockResolvedValue([]);
    mockMembers.mockResolvedValue([{ user_id: USER }, { user_id: "u2" }]);
  });

  it("회칙을 보고 동의한다", async () => {
    await renderScreen();
    expect(await screen.findByRole("header", { name: "회칙 동의" })).toBeTruthy();
    expect(await screen.findByText("목적")).toBeTruthy();
    expect(await screen.findByRole("text", { name: "0/2명 · 0%" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "확인하고 동의" }));
    await waitFor(() => expect(mockConsent).toHaveBeenCalledWith(VERSION));
  });
});
