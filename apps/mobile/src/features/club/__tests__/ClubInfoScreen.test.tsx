import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { setLocale } from "../../../lib/i18n";
import { ThemeProvider } from "../../../ui/theme";
import { useClubStore } from "../clubStore";
import { UpdateClubFailed, type ClubInfo } from "../infoApi";
import { ClubInfoScreen } from "../screens/ClubInfoScreen";

const CLUB = "c1111111-1111-4111-8111-111111111111";
const mockGet = jest.fn();
const mockUpdate = jest.fn();

jest.mock("expo-router", () => ({
  router: { back: jest.fn(), canGoBack: () => true, replace: jest.fn() },
}));

jest.mock("../../../lib/supabase/client", () => ({ getSupabase: jest.fn() }));

jest.mock("../infoApi", () => ({
  ...jest.requireActual("../infoApi"),
  getClubInfo: (...args: unknown[]) => mockGet(...args),
  updateClub: (...args: unknown[]) => mockUpdate(...args),
}));

const info: ClubInfo = {
  id: CLUB,
  name: "위시티 굿샷",
  sport: "golf",
  region: "화성시",
  intro: "매달 셋째 주 토요일",
  theme_color: "#1f5c45", // clubColors.green (T-210 리프레시 brand)
};

function setRole(role: "owner" | "member") {
  useClubStore.setState({
    activeClubId: CLUB,
    clubs: [{ id: CLUB, name: "위시티 굿샷", sport: "golf", role, level: 1 }],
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
        <ClubInfoScreen />
      </ThemeProvider>
    </SafeAreaProvider>,
  );
  await screen.findByLabelText("클럽 이름");
}

describe("SCR-424a 클럽 기본 정보 수정 (T-007c)", () => {
  beforeAll(async () => {
    await setLocale("ko");
  });

  beforeEach(() => {
    jest.clearAllMocks();
    setRole("owner");
    mockGet.mockResolvedValue({ info, sportLocked: false });
  });

  it("지금 값을 채워 보여주고, 바꾼 것만 저장한다", async () => {
    mockUpdate.mockResolvedValue({ ...info, name: "굿샷 골프회", theme_color: "#1f5f8b" });
    await renderScreen();
    expect(screen.getByRole("header", { name: "클럽 정보" })).toBeTruthy();
    expect(screen.getByLabelText("클럽 이름").props.value).toBe("위시티 굿샷");
    expect(screen.getByRole("radio", { name: "초록" })).toBeChecked();
    expect(screen.getByRole("button", { name: "저장" })).toBeDisabled();

    await fireEvent.changeText(screen.getByLabelText("클럽 이름"), " 굿샷 골프회 ");
    await fireEvent.press(screen.getByRole("radio", { name: "파랑" }));
    expect(screen.getByLabelText("엠블럼 미리보기, 굿")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "저장" }));

    await waitFor(() =>
      expect(mockUpdate).toHaveBeenCalledWith(CLUB, {
        name: "굿샷 골프회",
        theme_color: "#1f5f8b",
      }),
    );
    expect(await screen.findByText("저장했어요")).toBeTruthy();
    expect(useClubStore.getState().clubs[0]?.name).toBe("굿샷 골프회");
  });

  it("이름이 2자보다 짧으면 저장할 수 없다", async () => {
    await renderScreen();
    await fireEvent.changeText(screen.getByLabelText("클럽 이름"), "굿");
    expect(screen.getByRole("button", { name: "저장" })).toBeDisabled();
  });

  it("종목 잠금이면 종목을 바꿀 수 없다고 알려준다", async () => {
    mockGet.mockResolvedValue({ info, sportLocked: true });
    await renderScreen();
    expect(
      screen.getByText("경기 기록이나 종목 전용 데이터가 있어서 종목은 바꿀 수 없어요"),
    ).toBeTruthy();
    expect(screen.getByRole("tab", { name: "족구" })).toBeDisabled();
  });

  it("서버가 종목 변경을 거부하면 안내하고 종목을 잠근다", async () => {
    mockUpdate.mockRejectedValue(new UpdateClubFailed("sportLocked"));
    await renderScreen();
    await fireEvent.press(screen.getByRole("tab", { name: "족구" }));
    await fireEvent.press(screen.getByRole("button", { name: "저장" }));
    await waitFor(() => expect(mockUpdate).toHaveBeenCalledWith(CLUB, { sport: "jokgu" }));
    expect(
      (
        await screen.findAllByText(
          "경기 기록이나 종목 전용 데이터가 있어서 종목은 바꿀 수 없어요",
        )
      ).length,
    ).toBeGreaterThan(0);
  });

  it("회원에게는 운영진만 바꿀 수 있다고 알리고 입력을 막는다", async () => {
    setRole("member");
    await renderScreen();
    expect(screen.getByText("클럽 정보는 운영진만 바꿀 수 있어요")).toBeTruthy();
    expect(screen.getByLabelText("클럽 이름").props.editable).toBe(false);
    expect(screen.getByRole("button", { name: "저장" })).toBeDisabled();
  });

  it("목록에 없는 지금 색은 '지금 색'으로 고를 수 있게 남긴다", async () => {
    mockGet.mockResolvedValue({ info: { ...info, theme_color: "#1565c0" }, sportLocked: false });
    await renderScreen();
    expect(screen.getByRole("radio", { name: "지금 색" })).toBeChecked();
  });
});
