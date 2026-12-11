import { fireEvent, render, screen } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { setLocale } from "../../../lib/i18n";
import { ThemeProvider } from "../../../ui/theme";
import { useClubStore } from "../../club/clubStore";
import { SeriesListScreen } from "../screens/SeriesListScreen";

const CLUB = "c1111111-1111-4111-8111-111111111111";
const mockList = jest.fn();
const mockCancel = jest.fn();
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
  cancelEvent: (...args: unknown[]) => mockCancel(...args),
}));

jest.mock("../../../lib/datetime", () => ({
  ...jest.requireActual("../../../lib/datetime"),
  deviceTimeZone: () => "Asia/Seoul",
}));

function renderScreen() {
  return render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <ThemeProvider>
        <SeriesListScreen />
      </ThemeProvider>
    </SafeAreaProvider>,
  );
}

describe("SCR-439 SeriesListScreen (T-020c)", () => {
  beforeAll(async () => {
    await setLocale("ko");
  });

  beforeEach(() => {
    mockList.mockReset();
    mockCancel.mockReset();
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
        nextEventId: "e1",
        remaining: 11,
      },
      {
        id: "a2",
        title: "화목 족구",
        rrule: "FREQ=WEEKLY;INTERVAL=2;BYDAY=TU,TH",
        time: "20:00",
        continuous: true,
        nextAt: "2027-01-05T11:00:00+00:00",
        nextEventId: "e2",
        remaining: 12,
      },
      {
        id: "a3",
        title: "지난 모임",
        rrule: "FREQ=MONTHLY;BYMONTHDAY=-1",
        time: "19:00",
        continuous: false,
        nextAt: null,
        nextEventId: null,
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
    expect(screen.queryByRole("button", { name: "굿샷 월례회 끝내기" })).toBeNull();
  });

  it("운영진은 [끝내기]로 다음 회차부터 이후 일정을 모두 취소한다 (FR-A32 ⑥)", async () => {
    useClubStore.setState({
      activeClubId: CLUB,
      clubs: [{ id: CLUB, name: "굿샷", sport: "golf", role: "owner", level: 1 }],
    });
    const row = {
      id: "a1",
      title: "굿샷 월례회",
      rrule: "FREQ=MONTHLY;BYDAY=3SU",
      time: "07:30",
      continuous: false,
      nextAt: "2027-02-20T22:30:00+00:00",
      nextEventId: "e1",
      remaining: 11,
    };
    mockList.mockResolvedValueOnce([row]).mockResolvedValueOnce([]);
    mockCancel.mockResolvedValue({ cancelled: 11, skipped_with_records: 0 });
    await renderScreen();
    await fireEvent.press(await screen.findByRole("button", { name: "굿샷 월례회 끝내기" }));
    expect(screen.getByText("반복 일정을 끝낼까요?")).toBeTruthy();
    expect(
      screen.getByText(
        "2월 21일 (일)부터 남은 11개를 취소하고 더 만들지 않아요. 참석 응답한 사람에게 알려요.",
      ),
    ).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "끝내기" }));
    expect(mockCancel).toHaveBeenCalledWith("e1", "following", null);
    expect(await screen.findByText("굿샷 월례회 반복을 끝냈어요")).toBeTruthy();
    expect(screen.getByText("아직 반복 일정이 없어요")).toBeTruthy();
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
