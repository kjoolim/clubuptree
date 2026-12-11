import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { setLocale } from "../../../lib/i18n";
import { ThemeProvider } from "../../../ui/theme";
import { useClubStore } from "../../club/clubStore";
import type { PlanItem, SeriesPlan } from "../planApi";
import { YearPlanScreen } from "../screens/YearPlanScreen";

const CLUB = "c1111111-1111-4111-8111-111111111111";
const SERIES = "a1111111-1111-4111-8111-111111111111";
const NEXT = "a2222222-2222-4222-8222-222222222222";
const SOL = "b1111111-1111-4111-8111-111111111111";
const SKY = "b2222222-2222-4222-8222-222222222222";
const mockGet = jest.fn();
const mockUpdate = jest.fn();
const mockCopy = jest.fn();
const mockPlaces = jest.fn();
const mockPush = jest.fn();

jest.mock("expo-router", () => ({
  router: {
    back: jest.fn(),
    canGoBack: () => true,
    replace: jest.fn(),
    push: (...args: unknown[]) => mockPush(...args),
  },
  useFocusEffect: (cb: () => void) => {
    const { useEffect } = jest.requireActual<typeof import("react")>("react");
    useEffect(cb, [cb]);
  },
}));

jest.mock("../planApi", () => ({
  getSeriesPlan: (...args: unknown[]) => mockGet(...args),
  updateSeriesPlan: (...args: unknown[]) => mockUpdate(...args),
  copySeriesNextYear: (...args: unknown[]) => mockCopy(...args),
}));

jest.mock("../../places/api", () => ({
  listPlaces: (...args: unknown[]) => mockPlaces(...args),
}));

jest.mock("../../../lib/datetime", () => ({
  ...jest.requireActual("../../../lib/datetime"),
  deviceTimeZone: () => "Asia/Seoul",
}));

const ev = (i: number) => `e${String(i).padStart(7, "0")}-0000-4000-8000-000000000000`;

function item(i: number, patch: Partial<PlanItem> = {}): PlanItem {
  const mm = String(i).padStart(2, "0");
  return {
    event_id: ev(i),
    series_index: i,
    starts_at: `2099-${mm}-15T07:30:00+09:00`,
    place_id: SOL,
    place_name: "솔빛CC",
    place_url: null,
    tee_time: i <= 3 ? `2099-${mm}-15T07:30:00+09:00` : null,
    cancelled: false,
    overridden: [],
    has_records: false,
    ...patch,
  };
}

function plan(patch: Partial<SeriesPlan["series"]> = {}, items?: PlanItem[]): SeriesPlan {
  return {
    series: {
      id: SERIES,
      club_id: CLUB,
      rrule: "FREQ=MONTHLY;BYDAY=3SU",
      dtstart_local: "2099-01-01T07:30:00",
      tz: "Asia/Seoul",
      until_date: "2099-12-31",
      max_count: null,
      title: "월례회",
      place_name: "솔빛CC",
      season_label: "2099 월례회",
      ended_at: null,
      next_of: null,
      next_series_id: null,
      ...patch,
    },
    items: items ?? Array.from({ length: 12 }, (_, i) => item(i + 1)),
  };
}

function setRole(role: "member" | "admin") {
  useClubStore.setState({
    activeClubId: CLUB,
    clubs: [{ id: CLUB, name: "굿샷", sport: "golf", role, level: 1 }],
  });
}

function renderScreen() {
  return render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <ThemeProvider>
        <YearPlanScreen seriesId={SERIES} />
      </ThemeProvider>
    </SafeAreaProvider>,
  );
}

async function expand() {
  await fireEvent.press(await screen.findByRole("button", { name: /^4~12월 9회 · 솔빛CC$/ }));
}

describe("SCR-439a YearPlanScreen (T-020e)", () => {
  beforeAll(async () => {
    await setLocale("ko");
  });

  beforeEach(() => {
    mockGet.mockReset();
    mockUpdate.mockReset();
    mockCopy.mockReset();
    mockPush.mockReset();
    mockPlaces.mockResolvedValue([
      { id: SOL, name: "솔빛CC", map_url: null, is_default: true, archived_at: null },
      { id: SKY, name: "하늘숲CC", map_url: null, is_default: false, archived_at: null },
    ]);
  });

  it("회원은 회차 표를 보고, 뒤쪽 같은 장소 회차는 접혀 있다가 펼친다", async () => {
    setRole("member");
    mockGet.mockResolvedValue(
      plan({}, [
        ...Array.from({ length: 6 }, (_, i) => item(i + 1)),
        item(7, { cancelled: true }),
        ...Array.from({ length: 5 }, (_, i) => item(i + 8)),
      ]),
    );
    await renderScreen();
    expect(await screen.findByText("2099 월례회 연간 일정")).toBeTruthy();
    expect(screen.getByText("매월 셋째 일요일 · 기본 솔빛CC · 12회")).toBeTruthy();
    expect(screen.getByLabelText("1월 15일 (목), 솔빛CC, 07:30")).toBeTruthy();
    expect(screen.getByLabelText("4월 15일 (수), 솔빛CC, 미정")).toBeTruthy();
    expect(screen.getByLabelText("7월 15일 (수), 쉬는 달, 취소")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /1월 15일/ })).toBeNull();
    const fold = screen.getByRole("button", { name: "8~12월 5회 · 솔빛CC" });
    await fireEvent.press(fold);
    expect(screen.getByLabelText("12월 15일 (화), 솔빛CC, 미정")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /이어 만들기/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /저장/ })).toBeNull();
  });

  it("운영진: 2월 장소·7월 쉬는 달을 고치고 한 번에 저장한다", async () => {
    setRole("admin");
    mockGet.mockResolvedValue(plan());
    mockUpdate.mockResolvedValue({ updated: 1, cancelled: 1, skipped_with_records: 0 });
    await renderScreen();
    await fireEvent.press(
      await screen.findByRole("button", { name: "2월 15일 (일), 솔빛CC, 07:30" }),
    );
    await waitFor(() => expect(mockPlaces).toHaveBeenCalled());
    await fireEvent.press(screen.getByRole("button", { name: "하늘숲CC" }));
    await fireEvent.press(screen.getByRole("button", { name: "적용" }));
    expect(
      screen.getByRole("button", { name: "2월 15일 (일), 하늘숲CC, 07:30, 변경" }),
    ).toBeTruthy();
    await expand();

    await fireEvent.press(screen.getByRole("button", { name: "7월 15일 (수), 솔빛CC, 미정" }));
    await fireEvent.press(screen.getByRole("button", { name: "쉬는 달로 바꾸기" }));
    expect(screen.getByText("고친 회차 2개 · 저장하면 참석 응답자에게 한 번 알려요")).toBeTruthy();
    expect(screen.getByRole("button", { name: /이어 만들기/ })).toBeDisabled();

    await fireEvent.press(screen.getByRole("button", { name: "변경 2건 저장" }));
    await waitFor(() => expect(mockUpdate).toHaveBeenCalled());
    expect(mockUpdate).toHaveBeenCalledWith(SERIES, [
      { event_id: ev(2), place_id: SKY, place_name: null, place_url: null },
      { event_id: ev(7), cancel: true },
    ]);
    expect(await screen.findByText("회차 2개를 저장했어요.")).toBeTruthy();
    expect(mockGet).toHaveBeenCalledTimes(2);
  });

  it("고친 내용 되돌리기·쉬는 달 취소", async () => {
    setRole("admin");
    mockGet.mockResolvedValue(plan());
    await renderScreen();
    await expand();
    await fireEvent.press(
      await screen.findByRole("button", { name: "5월 15일 (금), 솔빛CC, 미정" }),
    );
    await fireEvent.press(screen.getByRole("button", { name: "쉬는 달로 바꾸기" }));
    await fireEvent.press(
      screen.getByRole("button", { name: "5월 15일 (금), 쉬는 달, 취소, 변경" }),
    );
    await fireEvent.press(screen.getByRole("button", { name: "쉬는 달 취소" }));
    expect(screen.getByRole("button", { name: "5월 15일 (금), 솔빛CC, 미정" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /건 저장/ })).toBeNull();
  });

  it("기록이 남으면 저장 결과에 알려 준다", async () => {
    setRole("admin");
    mockGet.mockResolvedValue(plan());
    mockUpdate.mockResolvedValue({ updated: 0, cancelled: 0, skipped_with_records: 1 });
    await renderScreen();
    await expand();
    await fireEvent.press(
      await screen.findByRole("button", { name: "6월 15일 (월), 솔빛CC, 미정" }),
    );
    await fireEvent.press(screen.getByRole("button", { name: "쉬는 달로 바꾸기" }));
    await fireEvent.press(screen.getByRole("button", { name: "변경 1건 저장" }));
    expect(
      await screen.findByText("회차 0개를 저장했어요. 기록이 있는 1개는 그대로 뒀어요."),
    ).toBeTruthy();
  });

  it("다음 해 이어 만들기: 바꾼 장소를 가져올지 고르고 새 일정표로 간다", async () => {
    setRole("admin");
    mockGet.mockResolvedValue(
      plan({}, [
        item(1),
        item(2, { place_id: SKY, place_name: "하늘숲CC", overridden: ["place"] }),
        item(3),
      ]),
    );
    mockCopy.mockResolvedValue({ series_id: NEXT, event_ids: [] });
    await renderScreen();
    await fireEvent.press(await screen.findByRole("button", { name: "2100년 일정 이어 만들기" }));
    expect(
      screen.getByRole("radio", { name: "올해 바꾼 장소를 같은 달에 쓰기, 2월 하늘숲CC" }),
    ).toBeChecked();
    await fireEvent.press(screen.getByRole("radio", { name: "모두 기본 장소로, 기본 솔빛CC" }));
    await fireEvent.press(screen.getByRole("button", { name: "2100년 일정 만들기" }));
    await waitFor(() => expect(mockCopy).toHaveBeenCalledWith(SERIES, false));
    expect(mockPush).toHaveBeenCalledWith(`/club/series/${NEXT}`);
  });

  it("이미 이어 만든 해가 있으면 보러 간다 (회원도)", async () => {
    setRole("member");
    mockGet.mockResolvedValue(plan({ next_series_id: NEXT }));
    await renderScreen();
    await fireEvent.press(await screen.findByRole("button", { name: "2100년 일정 보기" }));
    expect(mockPush).toHaveBeenCalledWith(`/club/series/${NEXT}`);
  });

  it("공유 시트에서 글로 공유할 수 있다", async () => {
    setRole("member");
    mockGet.mockResolvedValue(plan());
    await renderScreen();
    await fireEvent.press(await screen.findByRole("button", { name: "공유" }));
    expect(screen.getByText("연간 일정 공유")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /공유|복사/ }).length).toBeGreaterThan(1);
  });

  it("불러오지 못하면 다시 시도할 수 있다", async () => {
    setRole("member");
    mockGet.mockRejectedValueOnce(new Error("x")).mockResolvedValue(plan());
    await renderScreen();
    await fireEvent.press(await screen.findByRole("button", { name: "다시 불러오기" }));
    expect(await screen.findByText("2099 월례회 연간 일정")).toBeTruthy();
  });
});
