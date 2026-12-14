import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { setLocale } from "../../../lib/i18n";
import { ThemeProvider } from "../../../ui/theme";
import { useClubStore } from "../../club/clubStore";
import { StorageScreen } from "../screens/StorageScreen";

const CLUB = "c1111111-1111-4111-8111-111111111111";

const mockDashboard = jest.fn();
const mockDelete = jest.fn();
const mockPush = jest.fn();

jest.mock("expo-router", () => ({
  router: {
    push: (...a: unknown[]) => mockPush(...a),
    canGoBack: () => true,
    back: jest.fn(),
    replace: jest.fn(),
  },
}));

const mockListReports = jest.fn();

jest.mock("../api", () => ({
  getStorageDashboard: (...a: unknown[]) => mockDashboard(...a),
  mediaDelete: (...a: unknown[]) => mockDelete(...a),
  listMediaReports: (...a: unknown[]) => mockListReports(...a),
}));

const dash = {
  club_id: CLUB,
  used_bytes: 1000,
  reserved_bytes: 0,
  quota_bytes: 5_368_709_120,
  file_count: 1,
  last_alert_pct: 0,
  reconciled_at: null,
  usage_pct: 12.5,
  plan_code: "free",
  albums: [
    {
      album_id: "a1111111-1111-4111-8111-111111111111",
      title: "정모",
      bytes: 1000,
      file_count: 1,
    },
  ],
  large_media: [
    {
      media_id: "m1111111-1111-4111-8111-111111111111",
      album_id: "a1111111-1111-4111-8111-111111111111",
      album_title: "정모",
      kind: "image" as const,
      total_bytes: 1000,
      created_at: "2026-12-01T00:00:00Z",
    },
  ],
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
        <StorageScreen />
      </ThemeProvider>
    </SafeAreaProvider>,
  );
}

describe("StorageScreen (SCR-422 / T-073)", () => {
  beforeEach(async () => {
    await setLocale("ko");
    jest.clearAllMocks();
    useClubStore.setState({
      activeClubId: CLUB,
      clubs: [{ id: CLUB, name: "위시티", sport: "golf", role: "owner", level: 1 }],
    });
    mockDashboard.mockResolvedValue(dash);
    mockDelete.mockResolvedValue(undefined);
    mockListReports.mockResolvedValue([]);
  });

  it("운영진에게 게이지·큰 파일·정리하기를 보여 준다", async () => {
    await renderScreen();
    await waitFor(() => {
      expect(screen.getByText("클럽 저장 공간")).toBeTruthy();
    });
    expect(screen.getByLabelText(/저장 공간 .*퍼센트/)).toBeTruthy();
    expect(screen.getByText("큰 파일")).toBeTruthy();
    expect(screen.getByRole("button", { name: /정리하기/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: "플랜 보기" })).toBeTruthy();
  });

  it("정리하기를 누르면 mediaDelete를 호출한다", async () => {
    await renderScreen();
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /정리하기/ })).toBeTruthy();
    });
    fireEvent.press(screen.getByRole("button", { name: /정리하기/ }));
    await waitFor(() => {
      expect(mockDelete).toHaveBeenCalledWith([
        "m1111111-1111-4111-8111-111111111111",
      ]);
    });
  });
});
