import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { setLocale } from "../../../lib/i18n";
import { ThemeProvider } from "../../../ui/theme";
import { useClubStore } from "../../club/clubStore";
import { AlbumDetailScreen } from "../screens/AlbumDetailScreen";

const CLUB = "c1111111-1111-4111-8111-111111111111";
const ALBUM = "a1111111-1111-4111-8111-111111111111";

const mockGetAlbum = jest.fn();
const mockListMedia = jest.fn();
const mockCount = jest.fn();
const mockUsage = jest.fn();
const mockReadUrls = jest.fn();
const mockPick = jest.fn();
const mockPrepare = jest.fn();
const mockUpload = jest.fn();

jest.mock("expo-router", () => ({
  router: { push: jest.fn(), back: jest.fn() },
  useLocalSearchParams: () => ({ id: ALBUM }),
}));

jest.mock("../../../lib/platform", () => ({
  imagePicker: { pickImages: (...a: unknown[]) => mockPick(...a) },
}));

jest.mock("../upload", () => ({
  prepareImages: (...a: unknown[]) => mockPrepare(...a),
  uploadPreparedBatch: (...a: unknown[]) => mockUpload(...a),
}));

jest.mock("../api", () => ({
  getAlbum: (...a: unknown[]) => mockGetAlbum(...a),
  listAlbumMedia: (...a: unknown[]) => mockListMedia(...a),
  countAlbumMedia: (...a: unknown[]) => mockCount(...a),
  getStorageUsage: (...a: unknown[]) => mockUsage(...a),
  mediaReadUrls: (...a: unknown[]) => mockReadUrls(...a),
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
        <AlbumDetailScreen />
      </ThemeProvider>
    </SafeAreaProvider>,
  );
}

describe("AlbumDetailScreen (SCR-420 / T-072)", () => {
  beforeEach(async () => {
    await setLocale("ko");
    jest.clearAllMocks();
    useClubStore.setState({
      activeClubId: CLUB,
      clubs: [{ id: CLUB, name: "위시티", sport: "golf", role: "owner", level: 1 }],
    });
    mockGetAlbum.mockResolvedValue({
      id: ALBUM,
      club_id: CLUB,
      title: "12월 12일 정기 모임",
      visibility: "members",
      created_by: "u1111111-1111-4111-8111-111111111111",
      created_at: "2026-12-12T00:00:00Z",
    });
    mockListMedia.mockResolvedValue([]);
    mockCount.mockResolvedValue({ images: 0, videos: 0 });
    mockUsage.mockResolvedValue({
      club_id: CLUB,
      used_bytes: 4_100_000_000,
      reserved_bytes: 0,
      quota_bytes: 5_000_000_000,
      file_count: 10,
    });
    mockReadUrls.mockResolvedValue({});
  });

  it("운영진에게 저장 공간 배너와 빈 앨범 CTA를 보여준다", async () => {
    await renderScreen();
    expect(await screen.findByText("12월 12일 정기 모임")).toBeTruthy();
    expect(await screen.findByText(/클럽 저장 공간 82% 사용 중/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "첫 사진 올리기" })).toBeTruthy();
  });

  it("한도 초과 오류를 한국어로 보여준다", async () => {
    const { MediaApiError } = jest.requireActual("../errors") as typeof import("../errors");
    mockPick.mockResolvedValue([
      { clientId: "1", mime: "image/jpeg", source: new Blob(["x"]) },
    ]);
    mockPrepare.mockResolvedValue([
      {
        clientId: "1",
        mime: "image/jpeg",
        sha256: "a".repeat(64),
        width: 10,
        height: 10,
        lgBlob: new Blob(["x"]),
        thBlob: new Blob(["y"]),
        variants: { orig: 0, lg: 1, th: 1 },
      },
    ]);
    mockUpload.mockRejectedValue(new MediaApiError("QUOTA_EXCEEDED"));
    await renderScreen();
    await fireEvent.press(await screen.findByRole("button", { name: "첫 사진 올리기" }));
    await waitFor(() =>
      expect(
        screen.getByText("클럽 저장 공간이 가득 찼어요. 운영진에게 알렸어요"),
      ).toBeTruthy(),
    );
  });

  it("업로드 init 네트워크 실패 시에도 [다시 시도]가 보인다 (FLOW-10)", async () => {
    const { MediaApiError } = jest.requireActual("../errors") as typeof import("../errors");
    mockPick.mockResolvedValue([
      { clientId: "1", mime: "image/jpeg", source: new Blob(["x"]) },
    ]);
    mockPrepare.mockResolvedValue([
      {
        clientId: "1",
        mime: "image/jpeg",
        sha256: "a".repeat(64),
        width: 10,
        height: 10,
        lgBlob: new Blob(["x"]),
        thBlob: new Blob(["y"]),
        variants: { orig: 0, lg: 1, th: 1 },
      },
    ]);
    mockUpload.mockRejectedValue(new MediaApiError("NETWORK"));
    await renderScreen();
    await fireEvent.press(await screen.findByRole("button", { name: "첫 사진 올리기" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "다시 시도" })).toBeTruthy());
    expect(screen.getByText(/1장 실패/)).toBeTruthy();
  });

  it("회원은 저장 공간 배너를 보지 못한다", async () => {
    useClubStore.setState({
      activeClubId: CLUB,
      clubs: [{ id: CLUB, name: "위시티", sport: "golf", role: "member", level: 1 }],
    });
    await renderScreen();
    await screen.findByText("12월 12일 정기 모임");
    expect(screen.queryByText(/클럽 저장 공간/)).toBeNull();
  });
});
