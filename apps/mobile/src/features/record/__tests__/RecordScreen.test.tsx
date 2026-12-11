import { fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { setLocale } from "../../../lib/i18n";
import { ThemeProvider } from "../../../ui/theme";
import { useClubStore } from "../../club/clubStore";
import type { FeedMatch } from "../api";
import { RecordScreen } from "../screens/RecordScreen";

const CLUB = "c1111111-1111-4111-8111-111111111111";
const ME = "a0000000-0000-4000-8000-000000000001";
const OTHER = "a0000000-0000-4000-8000-000000000002";
const NOW = Date.parse("2026-12-10T09:00:00Z");

const mockFeed = jest.fn();
const mockDeltas = jest.fn();
const mockMembers = jest.fn();
const mockConfirm = jest.fn();
const mockPush = jest.fn();
const mockRefresh = jest.fn();

jest.mock("expo-router", () => ({
  router: { push: (...args: unknown[]) => mockPush(...args) },
}));

jest.mock("../api", () => ({
  listRecordFeed: (...args: unknown[]) => mockFeed(...args),
  listMyEloDeltas: (...args: unknown[]) => mockDeltas(...args),
}));

jest.mock("../../club/membersApi", () => ({
  listClubMembers: (...args: unknown[]) => mockMembers(...args),
}));

jest.mock("../../matches/api", () => ({
  confirmMatch: (...args: unknown[]) => mockConfirm(...args),
}));

jest.mock("../../navigation/useBarCounts", () => ({
  useBarCountsRefresh: { getState: () => ({ refresh: mockRefresh }) },
}));

jest.mock("../../../lib/auth/AuthContext", () => ({
  useAuth: () => ({ user: { id: "a0000000-0000-4000-8000-000000000001" } }),
}));

jest.mock("../../../lib/datetime", () => ({
  ...jest.requireActual("../../../lib/datetime"),
  deviceTimeZone: () => "Asia/Seoul",
}));

const PENDING_ID = "d1111111-1111-4111-8111-111111111111";
const CONFIRMED_ID = "d2222222-2222-4222-8222-222222222222";

function match(over: Partial<FeedMatch>): FeedMatch {
  return {
    id: PENDING_ID,
    sport: "jokgu",
    status: "pending",
    played_at: "2026-12-10T07:10:00Z",
    entered_by: OTHER,
    auto_confirm_at: "2026-12-12T07:10:00Z",
    match_participants: [
      { user_id: OTHER, side: 1, result: null },
      { user_id: ME, side: 2, result: null },
    ],
    jokgu_sets: [
      { set_no: 1, side1: 15, side2: 12 },
      { set_no: 2, side1: 13, side2: 15 },
      { set_no: 3, side1: 15, side2: 9 },
    ],
    golf_rounds: null,
    golf_scores: [],
    ...over,
  };
}

const CONFIRMED = match({
  id: CONFIRMED_ID,
  status: "confirmed",
  played_at: "2026-12-08T07:10:00Z",
  entered_by: ME,
});

function setClub(sport: "golf" | "jokgu") {
  useClubStore.setState({
    activeClubId: CLUB,
    clubs: [{ id: CLUB, name: "위시티 족구", sport, role: "member", level: 1 }],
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
        <RecordScreen />
      </ThemeProvider>
    </SafeAreaProvider>,
  );
}

describe("SCR-201 RecordScreen (T-035a)", () => {
  beforeAll(async () => {
    await setLocale("ko");
  });

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Date, "now").mockReturnValue(NOW);
    setClub("jokgu");
    mockFeed.mockResolvedValue([match({}), CONFIRMED]);
    mockDeltas.mockResolvedValue({ [CONFIRMED_ID]: -9.4 });
    mockMembers.mockResolvedValue([
      { user_id: ME, name: "김운영" },
      { user_id: OTHER, name: "이성민" },
    ]);
    mockConfirm.mockResolvedValue(undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("목업 순서: 제목 → 확인 요청 n건 카드 → 최근 경기 → 경기 기록하기", async () => {
    await renderScreen();
    expect(await screen.findByRole("header", { name: "확인 요청 1건" })).toBeTruthy();
    expect(screen.getByRole("header", { name: "기록" })).toBeTruthy();

    const card = screen.getByLabelText("확인 요청: 족구 · 오늘 오후 4:10 · 입력 이성민");
    expect(within(card).getByText("● 1팀")).toBeTruthy();
    expect(within(card).getByText("2 : 1")).toBeTruthy();
    expect(within(card).getByText("▲ 2팀 (나)")).toBeTruthy();
    expect(within(card).getByText("세트 15:12 · 13:15 · 15:9")).toBeTruthy();
    expect(within(card).getByRole("button", { name: "결과 맞아요" })).toBeTruthy();
    expect(within(card).getByRole("button", { name: "이의제기" })).toBeTruthy();

    expect(screen.getByRole("header", { name: "최근 경기" })).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "패 1:2 · 2팀, 상대 확인을 기다리는 중 · 47시간 남음" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "패 1:2 · 2팀, 확정 · 실력 점수 −9.4" }),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "경기 기록하기" })).toBeTruthy();
    expect(mockFeed).toHaveBeenCalledWith(CLUB, ME);
    expect(mockDeltas).toHaveBeenCalledWith(CLUB, ME, [CONFIRMED_ID]);
  });

  it("결과 맞아요를 누르면 확정하고 다시 불러온 뒤 탭 배지를 갱신한다", async () => {
    await renderScreen();
    await screen.findByRole("header", { name: "확인 요청 1건" });
    mockFeed.mockResolvedValue([match({ status: "confirmed" }), CONFIRMED]);
    await fireEvent.press(screen.getByRole("button", { name: "결과 맞아요" }));
    await waitFor(() => expect(mockRefresh).toHaveBeenCalled());
    expect(mockConfirm).toHaveBeenCalledWith(PENDING_ID);
    expect(screen.queryByRole("header", { name: /확인 요청/ })).toBeNull();
  });

  it("이의제기는 경기 상세로, 최근 경기 줄도 상세로 간다", async () => {
    await renderScreen();
    await fireEvent.press(await screen.findByRole("button", { name: "이의제기" }));
    expect(mockPush).toHaveBeenCalledWith(`/match/${PENDING_ID}`);
    await fireEvent.press(screen.getByRole("button", { name: /확정 · 실력 점수/ }));
    expect(mockPush).toHaveBeenCalledWith(`/match/${CONFIRMED_ID}`);
  });

  it("확인할 경기가 없으면 확인 요청 영역을 숨긴다", async () => {
    mockFeed.mockResolvedValue([CONFIRMED]);
    await renderScreen();
    expect(await screen.findByRole("header", { name: "최근 경기" })).toBeTruthy();
    expect(screen.queryByRole("header", { name: /확인 요청/ })).toBeNull();
  });

  it("경기가 없으면 빈 상태와 첫 경기 기록하기, 골프 클럽은 골프 입력으로", async () => {
    setClub("golf");
    mockFeed.mockResolvedValue([]);
    await renderScreen();
    await fireEvent.press(await screen.findByRole("button", { name: "첫 경기 기록하기" }));
    expect(screen.getByText("아직 경기 기록이 없어요")).toBeTruthy();
    expect(mockPush).toHaveBeenCalledWith("/match/new/golf");
    await fireEvent.press(screen.getByRole("button", { name: "경기 기록하기" }));
    expect(mockPush).toHaveBeenLastCalledWith("/match/new/golf");
  });

  it("불러오기에 실패하면 안내와 새로고침", async () => {
    mockFeed.mockRejectedValueOnce(new Error("x"));
    await renderScreen();
    expect(await screen.findByText("기록을 불러오지 못했어요")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "새로고침" }));
    expect(await screen.findByRole("header", { name: "확인 요청 1건" })).toBeTruthy();
  });

  it("확정에 실패하면 안내를 보여 준다", async () => {
    mockConfirm.mockRejectedValueOnce(new Error("x"));
    await renderScreen();
    await fireEvent.press(await screen.findByRole("button", { name: "결과 맞아요" }));
    expect(await screen.findByText("기록을 불러오지 못했어요")).toBeTruthy();
    expect(mockRefresh).not.toHaveBeenCalled();
  });
});
