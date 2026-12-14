import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { setLocale } from "../../../lib/i18n";
import { ThemeProvider } from "../../../ui/theme";
import { InviteBylawsScreen } from "../screens/InviteBylawsScreen";

const VERSION = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1";
const CLUB = "c1111111-1111-4111-8111-111111111111";
const USER = "u1111111-1111-4111-8111-111111111111";
const mockPreview = jest.fn();
const mockAccept = jest.fn();
const mockActivate = jest.fn();
const mockReplace = jest.fn();

jest.mock("../api", () => ({
  previewInvite: (...args: unknown[]) => mockPreview(...args),
}));

jest.mock("../acceptApi", () => ({
  acceptInvite: (...args: unknown[]) => mockAccept(...args),
}));

jest.mock("../activateJoinedClub", () => ({
  activateJoinedClub: (...args: unknown[]) => mockActivate(...args),
}));

jest.mock("../../../lib/auth/AuthContext", () => ({
  useAuth: () => ({ user: { id: USER } }),
}));

jest.mock("expo-router", () => ({
  router: {
    push: jest.fn(),
    back: jest.fn(),
    canGoBack: () => true,
    replace: (...args: unknown[]) => mockReplace(...args),
  },
}));

async function renderScreen() {
  return render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <ThemeProvider>
        <InviteBylawsScreen code="AB2CD3" displayName="김회원" />
      </ThemeProvider>
    </SafeAreaProvider>,
  );
}

describe("SCR-008 InviteBylawsScreen (T-065, FR-F06)", () => {
  beforeAll(async () => {
    await setLocale("ko");
  });

  afterEach(() => cleanup());

  beforeEach(() => {
    jest.clearAllMocks();
    mockPreview.mockResolvedValue({
      code: "AB2CD3",
      club: { id: CLUB, name: "굿샷", sport: "golf" },
      member_count: 3,
      requires_bylaw_consent: true,
      require_real_name: false,
      join_mode: "auto",
      bylaw_summary: {
        version_id: VERSION,
        version_no: 1,
        articles: [{ number: "제1조", title: "목적", body: "친목을 도모한다" }],
      },
    });
    mockAccept.mockResolvedValue({
      club_id: CLUB,
      status: "active",
      restored: false,
    });
  });

  it("현행 회칙을 보고 동의하고 가입한다", async () => {
    await renderScreen();
    expect(await screen.findByRole("header", { name: "회칙 동의" })).toBeTruthy();
    expect(await screen.findByText("목적")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "동의하고 가입" }));
    await waitFor(() =>
      expect(mockAccept).toHaveBeenCalledWith({
        code: "AB2CD3",
        displayName: "김회원",
        bylawVersionId: VERSION,
      }),
    );
    expect(mockActivate).toHaveBeenCalledWith(USER, CLUB);
    expect(mockReplace).toHaveBeenCalledWith(`/home?clubId=${CLUB}`);
  });
});
