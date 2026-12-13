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

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush, replace: mockReplace, canGoBack: () => false }),
  router: { canGoBack: () => false, replace: (...a: unknown[]) => mockReplace(...a) },
}));

jest.mock("../../../lib/auth/AuthContext", () => ({
  useAuth: () => ({ user: { id: USER } }),
}));

jest.mock("../membersApi", () => ({
  listMyClubs: () => mockList(),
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

describe("클럽 전환 화면", () => {
  beforeAll(async () => {
    await setLocale("ko");
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockSelect.mockResolvedValue(undefined);
    mockList.mockResolvedValue([
      { id: GOLF, name: "굿샷", sport: "golf", role: "owner", level: 1 },
      { id: JOKGU, name: "족구", sport: "jokgu", role: "member", level: 2 },
    ]);
    useClubStore.setState({
      activeClubId: GOLF,
      clubs: [
        { id: GOLF, name: "굿샷", sport: "golf", role: "owner", level: 1 },
        { id: JOKGU, name: "족구", sport: "jokgu", role: "member", level: 2 },
      ],
      hydrated: true,
    });
  });

  it("역할은 i18n으로 보이고, 새 클럽 만들기·뒤로가기가 있다", async () => {
    await renderScreen();
    expect(await screen.findByRole("header", { name: "클럽 전환" })).toBeTruthy();
    expect(screen.getByText("운영자")).toBeTruthy();
    expect(screen.getByText("회원")).toBeTruthy();
    expect(screen.getByRole("button", { name: "뒤로" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "새 클럽 만들기" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "새 클럽 만들기" }));
    expect(mockPush).toHaveBeenCalledWith("/club/new");
  });

  it("클럽을 고르면 저장하고 홈으로 간다", async () => {
    await renderScreen();
    await fireEvent.press(await screen.findByRole("button", { name: "족구 선택" }));
    await waitFor(() => expect(mockSelect).toHaveBeenCalledWith(USER, JOKGU));
    expect(mockReplace).toHaveBeenCalledWith("/home");
  });
});
