import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { setLocale } from "../../../lib/i18n";
import { ThemeProvider } from "../../../ui/theme";
import { useClubStore } from "../../club/clubStore";
import { MediaViewerScreen } from "../screens/MediaViewerScreen";

const CLUB = "c1111111-1111-4111-8111-111111111111";
const MID = "m1111111-1111-4111-8111-111111111111";
const USER = "u1111111-1111-4111-8111-111111111111";
const OTHER = "u2222222-2222-4222-8222-222222222222";

const mockGetMedia = jest.fn();
const mockReadUrls = jest.fn();
const mockDelete = jest.fn();
const mockReport = jest.fn();
const mockHide = jest.fn();
const mockUnhide = jest.fn();
const mockListReports = jest.fn();
const mockDismiss = jest.fn();
const mockSave = jest.fn();

jest.mock("expo-router", () => ({
  router: { push: jest.fn(), back: jest.fn() },
  useLocalSearchParams: () => ({ id: MID }),
}));

jest.mock("../../../lib/auth/AuthContext", () => ({
  useAuth: () => ({ user: { id: OTHER } }),
}));

jest.mock("../saveImage", () => ({
  saveImageFromUrl: (...a: unknown[]) => mockSave(...a),
}));

jest.mock("../localBlobCache", () => ({
  peekMediaBlobUrl: () => null,
}));

jest.mock("../api", () => ({
  getMedia: (...a: unknown[]) => mockGetMedia(...a),
  mediaReadUrls: (...a: unknown[]) => mockReadUrls(...a),
  mediaDelete: (...a: unknown[]) => mockDelete(...a),
  reportMedia: (...a: unknown[]) => mockReport(...a),
  hideMedia: (...a: unknown[]) => mockHide(...a),
  unhideMedia: (...a: unknown[]) => mockUnhide(...a),
  listMediaReports: (...a: unknown[]) => mockListReports(...a),
  dismissMediaReport: (...a: unknown[]) => mockDismiss(...a),
  mediaReportReasons: ["inappropriate", "spam", "harassment", "privacy", "other"],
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
        <MediaViewerScreen />
      </ThemeProvider>
    </SafeAreaProvider>,
  );
}

describe("MediaViewerScreen (SCR-421 / T-075)", () => {
  beforeEach(async () => {
    await setLocale("ko");
    jest.clearAllMocks();
    useClubStore.setState({
      activeClubId: CLUB,
      clubs: [{ id: CLUB, name: "위시티", sport: "golf", role: "owner", level: 1 }],
    });
    mockGetMedia.mockResolvedValue({
      id: MID,
      club_id: CLUB,
      album_id: "a1111111-1111-4111-8111-111111111111",
      uploader_id: USER,
      kind: "image",
      status: "ready",
      total_bytes: 100,
      created_at: "2026-12-12T00:00:00Z",
    });
    mockReadUrls.mockResolvedValue({
      [MID]: { url: "https://example.com/x.jpg", expires_at: "2099-01-01T00:00:00Z" },
    });
    mockListReports.mockResolvedValue([]);
    mockReport.mockResolvedValue({ media_id: MID, created: true });
    mockHide.mockResolvedValue(undefined);
  });

  it("신고 시트를 열고 사유를 고른다", async () => {
    await renderScreen();
    await waitFor(() => {
      expect(screen.getByLabelText("신고")).toBeTruthy();
    });
    fireEvent.press(screen.getByLabelText("신고"));
    await waitFor(() => {
      expect(screen.getByText("이 사진을 신고할까요?")).toBeTruthy();
    });
    fireEvent.press(screen.getByLabelText("부적절한 내용"));
    await waitFor(() => {
      expect(mockReport).toHaveBeenCalledWith(MID, "inappropriate");
    });
  });

  it("운영진은 숨기기 버튼을 본다", async () => {
    await renderScreen();
    await waitFor(() => {
      expect(screen.getByLabelText("숨기기")).toBeTruthy();
    });
    fireEvent.press(screen.getByLabelText("숨기기"));
    await waitFor(() => {
      expect(mockHide).toHaveBeenCalledWith(MID);
    });
  });
});
