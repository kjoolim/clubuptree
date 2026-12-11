import { fireEvent, render, screen } from "@testing-library/react-native";

import { setLocale } from "../../../lib/i18n";
import { ThemeProvider } from "../../../ui/theme";
import { useClubStore } from "../../club/clubStore";
import { SeriesListScreen } from "../screens/SeriesListScreen";

const CLUB = "c1111111-1111-4111-8111-111111111111";
const mockList = jest.fn();
const mockBack = jest.fn();

jest.mock("expo-router", () => ({
  router: { back: () => mockBack(), canGoBack: () => true, replace: jest.fn() },
  useFocusEffect: (cb: () => void) => {
    const { useEffect } = jest.requireActual<typeof import("react")>("react");
    useEffect(cb, [cb]);
  },
}));

jest.mock("../api", () => ({
  listSeries: (...args: unknown[]) => mockList(...args),
}));

jest.mock("../../../lib/datetime", () => ({
  ...jest.requireActual("../../../lib/datetime"),
  deviceTimeZone: () => "Asia/Seoul",
}));

function renderScreen() {
  return render(
    <ThemeProvider>
      <SeriesListScreen />
    </ThemeProvider>,
  );
}

describe("SCR-439 SeriesListScreen (T-020c)", () => {
  beforeAll(async () => {
    await setLocale("ko");
  });

  beforeEach(() => {
    mockList.mockReset();
    useClubStore.setState({
      activeClubId: CLUB,
      clubs: [{ id: CLUB, name: "굿샷", sport: "golf", role: "member", level: 1 }],
    });
  });

  it("규칙·시각, 다음 날짜, 남은 횟수(계속이면 계속)를 보여 준다", async () => {
    mockList.mockResolvedValue([
      {
        id: "a1",
        title: "굿샷 월례회",
        rrule: "FREQ=MONTHLY;BYDAY=3SU",
        time: "07:30",
        continuous: false,
        nextAt: "2027-02-20T22:30:00+00:00",
        remaining: 11,
      },
      {
        id: "a2",
        title: "화목 족구",
        rrule: "FREQ=WEEKLY;INTERVAL=2;BYDAY=TU,TH",
        time: "20:00",
        continuous: true,
        nextAt: "2027-01-05T11:00:00+00:00",
        remaining: 12,
      },
      {
        id: "a3",
        title: "지난 모임",
        rrule: "FREQ=MONTHLY;BYMONTHDAY=-1",
        time: "19:00",
        continuous: false,
        nextAt: null,
        remaining: 0,
      },
    ]);
    await renderScreen();
    expect(await screen.findByText("굿샷 월례회")).toBeTruthy();
    expect(mockList).toHaveBeenCalledWith(CLUB, expect.any(Date));
    expect(screen.getByText("매월 셋째 일요일 07:30")).toBeTruthy();
    expect(screen.getByText("다음 2월 21일 (일) · 남은 11회")).toBeTruthy();
    expect(screen.getByText("격주 화·목 20:00")).toBeTruthy();
    expect(screen.getByText("다음 1월 5일 (화) · 계속 이어서 만들어요")).toBeTruthy();
    expect(screen.getByText("매월 말일 19:00")).toBeTruthy();
    expect(screen.getByText("남은 일정이 없어요")).toBeTruthy();
    expect(
      screen.getByLabelText("굿샷 월례회, 매월 셋째 일요일 07:30, 다음 2월 21일 (일) · 남은 11회"),
    ).toBeTruthy();
  });

  it("없으면 안내", async () => {
    mockList.mockResolvedValueOnce([]);
    await renderScreen();
    expect(await screen.findByText("아직 반복 일정이 없어요")).toBeTruthy();
    expect(screen.getByText("일정 만들기에서 반복을 고르면 여기에 모여요.")).toBeTruthy();
  });

  it("불러오기 실패 → 안내와 다시 불러오기, 뒤로", async () => {
    mockList.mockRejectedValueOnce(new Error("x")).mockResolvedValueOnce([]);
    await renderScreen();
    expect(await screen.findByText("반복 일정을 불러오지 못했어요")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "다시 불러오기" }));
    expect(await screen.findByText("아직 반복 일정이 없어요")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "뒤로" }));
    expect(mockBack).toHaveBeenCalled();
  });
});
