import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { setLocale } from "../../../lib/i18n";
import { ThemeProvider } from "../../../ui/theme";
import { InviteJoinScreen } from "../screens/InviteJoinScreen";

const mockPreview = jest.fn();
const mockAccept = jest.fn();
const mockActivate = jest.fn();
const mockPush = jest.fn();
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
  useAuth: () => ({ user: { id: "u1111111-1111-4111-8111-111111111111" } }),
}));

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush, replace: mockReplace }),
}));

const preview = {
  code: "AB2CD3",
  club: { id: "c1111111-1111-4111-8111-111111111111", name: "굿샷", sport: "golf" },
  member_count: 3,
  requires_bylaw_consent: false,
  require_real_name: false,
  join_mode: "auto",
};

async function renderScreen() {
  return render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <ThemeProvider>
        <InviteJoinScreen code="AB2CD3" />
      </ThemeProvider>
    </SafeAreaProvider>,
  );
}

describe("InviteJoinScreen (T-065, FR-F06)", () => {
  beforeAll(async () => {
    await setLocale("ko");
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("회칙 동의가 꺼져 있으면 바로 가입한다", async () => {
    mockPreview.mockResolvedValue(preview);
    mockAccept.mockResolvedValue({ club_id: preview.club.id, status: "active", restored: false });
    await renderScreen();
    await fireEvent.press(await screen.findByRole("button", { name: "가입 신청" }));
    await waitFor(() =>
      expect(mockAccept).toHaveBeenCalledWith({ code: "AB2CD3", displayName: null }),
    );
    expect(mockActivate).toHaveBeenCalledWith(
      "u1111111-1111-4111-8111-111111111111",
      preview.club.id,
    );
    expect(mockReplace).toHaveBeenCalledWith(`/home?clubId=${preview.club.id}`);
  });

  it("회칙 동의가 켜져 있으면 회칙 화면으로 간다", async () => {
    mockPreview.mockResolvedValue({ ...preview, requires_bylaw_consent: true });
    await renderScreen();
    await fireEvent.press(await screen.findByRole("button", { name: "다음, 회칙 보기" }));
    expect(mockPush).toHaveBeenCalledWith("/invite/AB2CD3/bylaws");
    expect(mockAccept).not.toHaveBeenCalled();
  });
});
