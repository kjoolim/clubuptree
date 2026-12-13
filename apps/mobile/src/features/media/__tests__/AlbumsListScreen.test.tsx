import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { setLocale } from "../../../lib/i18n";
import { ThemeProvider } from "../../../ui/theme";
import { useClubStore } from "../../club/clubStore";
import { AlbumsListScreen } from "../screens/AlbumsListScreen";

const CLUB = "c1111111-1111-4111-8111-111111111111";
const ALBUM = "a1111111-1111-4111-8111-111111111111";

const mockList = jest.fn();
const mockCount = jest.fn();
const mockCreate = jest.fn();
const mockPush = jest.fn();

jest.mock("expo-router", () => ({
  router: {
    push: (...a: unknown[]) => mockPush(...a),
    back: jest.fn(),
  },
}));

jest.mock("../../../lib/auth/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u1111111-1111-4111-8111-111111111111" } }),
}));

jest.mock("../api", () => ({
  listAlbums: (...a: unknown[]) => mockList(...a),
  countAlbumMedia: (...a: unknown[]) => mockCount(...a),
  createAlbum: (...a: unknown[]) => mockCreate(...a),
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
        <AlbumsListScreen />
      </ThemeProvider>
    </SafeAreaProvider>,
  );
}

describe("AlbumsListScreen (SCR-419 / T-072)", () => {
  beforeEach(async () => {
    await setLocale("ko");
    mockList.mockReset();
    mockCount.mockReset();
    mockCreate.mockReset();
    mockPush.mockReset();
    useClubStore.setState({
      activeClubId: CLUB,
      clubs: [{ id: CLUB, name: "위시티", sport: "golf", role: "member", level: 1 }],
    });
  });

  it("앨범 행을 누르면 상세로 이동한다", async () => {
    mockList.mockResolvedValue([
      {
        id: ALBUM,
        club_id: CLUB,
        title: "12월 정기 모임",
        visibility: "members",
        created_by: "u1111111-1111-4111-8111-111111111111",
        created_at: "2026-12-12T00:00:00Z",
      },
    ]);
    mockCount.mockResolvedValue({ images: 46, videos: 3 });
    await renderScreen();
    await fireEvent.press(
      await screen.findByRole("button", {
        name: "12월 정기 모임, 사진 46 · 영상 3",
      }),
    );
    expect(mockPush).toHaveBeenCalledWith(`/album/${ALBUM}`);
  });

  it("빈 목록에서 앨범을 만든다", async () => {
    mockList.mockResolvedValue([]);
    mockCreate.mockResolvedValue({
      id: ALBUM,
      club_id: CLUB,
      title: "새 앨범",
      visibility: "members",
      created_by: "u1111111-1111-4111-8111-111111111111",
      created_at: "2026-12-14T00:00:00Z",
    });
    await renderScreen();
    const opens = await screen.findAllByRole("button", { name: "앨범 만들기" });
    await fireEvent.press(opens[0]!);
    await fireEvent.changeText(await screen.findByLabelText("앨범 이름"), "새 앨범");
    const confirms = screen.getAllByRole("button", { name: "앨범 만들기" });
    await fireEvent.press(confirms[confirms.length - 1]!);
    await waitFor(() =>
      expect(mockCreate).toHaveBeenCalledWith(
        expect.objectContaining({ clubId: CLUB, title: "새 앨범" }),
      ),
    );
    expect(mockPush).toHaveBeenCalledWith(`/album/${ALBUM}`);
  });
});
