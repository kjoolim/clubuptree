import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { setLocale } from "../../../lib/i18n";
import { ThemeProvider } from "../../../ui/theme";
import { useClubStore } from "../clubStore";
import { ClubSwitchScreen } from "../screens/ClubSwitchScreen";

const GOLF = "c1111111-1111-4111-8111-111111111111";
const JOKGU = "c2222222-2222-4222-8222-222222222222";
const USER = "u1111111-1111-4111-8111-111111111111";
const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockSelect = jest.fn();
const mockList = jest.fn();
let mockFrom: string | undefined;

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush, replace: mockReplace, canGoBack: () => false }),
  useLocalSearchParams: () => (mockFrom ? { from: mockFrom } : {}),
  router: { canGoBack: () => false, replace: (...a: unknown[]) => mockReplace(...a) },
}));

jest.mock("../../../lib/auth/AuthContext", () => ({
  useAuth: () => ({ user: { id: USER }, profile: { nickname: "민수" } }),
}));

jest.mock("../clubSwitchApi", () => ({
  listClubSwitchCards: () => mockList(),
  defaultEmblemColor: (sport: string) =>
    sport === "golf" ? "#1f5c45" : sport === "jokgu" ? "#1f5f8b" : "#b4472b",
}));

jest.mock("../selectActiveClub", () => ({
  selectActiveClub: (...args: unknown[]) => mockSelect(...args),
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
        <ClubSwitchScreen />
      </ThemeProvider>
    </SafeAreaProvider>,
  );
}

describe("클럽 선택/전환 화면 (SCR-005a)", () => {
  beforeAll(async () => {
    await setLocale("ko");
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockFrom = undefined;
    mockSelect.mockResolvedValue(undefined);
    mockList.mockResolvedValue([
      {
        id: GOLF,
        name: "굿샷",
        sport: "golf",
        role: "owner",
        level: 1,
        next_event: {
          title: "월례회",
          starts_at: "2099-06-14T06:00:00.000Z",
          place_name: "골프장",
        },
        unanswered_event_count: 1,
        pending_join_count: 2,
      },
      {
        id: JOKGU,
        name: "족구",
        sport: "jokgu",
        role: "member",
        level: 2,
        next_event: null,
        unanswered_event_count: 0,
        pending_join_count: 0,
      },
    ]);
    useClubStore.setState({
      activeClubId: GOLF,
      clubs: [
        { id: GOLF, name: "굿샷", sport: "golf", role: "owner", level: 1 },
        { id: JOKGU, name: "족구", sport: "jokgu", role: "member", level: 2 },
      ],
      hydrated: true,
      entryChoiceDone: false,
    });
  });

  it("상단 ▾로 열면 클럽 전환·뒤로가기가 있다", async () => {
    await renderScreen();
    expect(await screen.findByRole("header", { name: "클럽 전환" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "뒤로" })).toBeTruthy();
    expect(screen.getByText("골프 · 운영자")).toBeTruthy();
    expect(screen.getByText("족구 · 회원")).toBeTruthy();
    expect(screen.getByText("최근")).toBeTruthy();
    expect(screen.getByText("미응답 일정 1")).toBeTruthy();
    expect(screen.getByText("가입 신청 2")).toBeTruthy();
    expect(screen.getByRole("button", { name: "새 클럽 만들기" })).toBeTruthy();
  });

  it("시작 분기로 열면 클럽 선택·뒤로가기가 없다", async () => {
    mockFrom = "entry";
    await renderScreen();
    expect(await screen.findByRole("header", { name: "클럽 선택" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "뒤로" })).toBeNull();
    expect(screen.getByText("어느 클럽으로 갈까요?")).toBeTruthy();
  });

  it("클럽을 고르면 저장하고 홈으로 간다", async () => {
    await renderScreen();
    await fireEvent.press(await screen.findByRole("button", { name: "족구 선택" }));
    await waitFor(() => expect(mockSelect).toHaveBeenCalledWith(USER, JOKGU));
    expect(mockReplace).toHaveBeenCalledWith("/home");
  });

  it("새 클럽 만들기로 이동한다", async () => {
    await renderScreen();
    await fireEvent.press(await screen.findByRole("button", { name: "새 클럽 만들기" }));
    expect(mockPush).toHaveBeenCalledWith("/club/new");
  });
});
