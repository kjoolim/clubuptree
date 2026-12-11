import { fireEvent, render, screen } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { setLocale } from "../../../lib/i18n";
import { ThemeProvider } from "../../../ui/theme";
import { useClubStore } from "../../club/clubStore";
import { CourseEditScreen } from "../screens/CourseEditScreen";
import { NURI, SOL } from "./fixtures";

const CLUB = "c1111111-1111-4111-8111-111111111111";
const mockGet = jest.fn();
const mockBack = jest.fn();

jest.mock("expo-router", () => ({
  router: {
    back: (...args: unknown[]) => mockBack(...args),
    canGoBack: () => true,
    replace: jest.fn(),
  },
  useLocalSearchParams: () => ({ id: "v1" }),
}));

jest.mock("../api", () => ({
  ...jest.requireActual("../api"),
  getGolfVenue: (...args: unknown[]) => mockGet(...args),
  listMyGolfSuggestions: () => Promise.resolve([]),
}));

function asRole(role: "admin" | "member") {
  useClubStore.setState({
    activeClubId: CLUB,
    clubs: [{ id: CLUB, name: "굿샷", sport: "golf", role, level: 1 }],
  });
}

async function renderScreen() {
  await render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <ThemeProvider>
        <CourseEditScreen />
      </ThemeProvider>
    </SafeAreaProvider>,
  );
}

describe("SCR-438b /golf/venues/[id]/courses", () => {
  beforeAll(async () => {
    await setLocale("ko");
  });
  beforeEach(() => {
    mockGet.mockReset();
    mockBack.mockReset();
  });

  it("코스가 없고 운영진이면 등록 화면 (버튼은 등록하기)", async () => {
    asRole("admin");
    mockGet.mockResolvedValue(NURI);
    await renderScreen();
    expect(await screen.findByRole("button", { name: "등록하기" })).toBeTruthy();
    expect(mockGet).toHaveBeenCalledWith("v1");
    await fireEvent.press(screen.getByRole("button", { name: "뒤로" }));
    expect(mockBack).toHaveBeenCalled();
  });

  it("회원이거나 코스가 있으면 수정 제안 화면", async () => {
    asRole("member");
    mockGet.mockResolvedValue(NURI);
    await renderScreen();
    expect(await screen.findByText("코스 수정 제안")).toBeTruthy();
    asRole("admin");
    mockGet.mockResolvedValue(SOL);
    await renderScreen();
    expect(await screen.findByText("지금 코스")).toBeTruthy();
  });

  it("불러오지 못하면 다시 시도", async () => {
    asRole("admin");
    mockGet.mockRejectedValueOnce(new Error("x")).mockResolvedValueOnce(NURI);
    await renderScreen();
    await fireEvent.press(await screen.findByRole("button", { name: "다시 시도" }));
    expect(await screen.findByRole("button", { name: "등록하기" })).toBeTruthy();
  });
});
