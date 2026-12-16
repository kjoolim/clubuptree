import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { setLocale } from "../../../lib/i18n";
import { ThemeProvider } from "../../../ui/theme";
import { useClubStore } from "../../club/clubStore";
import { MatchDetailScreen } from "../screens/MatchDetailScreen";

const MATCH = "m1111111-1111-4111-8111-111111111111";
const CLUB = "c1111111-1111-4111-8111-111111111111";
const ME = "a0000000-0000-4000-8000-000000000001";
const U2 = "a0000000-0000-4000-8000-000000000002";

const mockBack = jest.fn();
const mockPush = jest.fn();
const mockGetMatch = jest.fn();
const mockParts = jest.fn();
const mockSets = jest.fn();
const mockGolfRound = jest.fn();
const mockGolfScores = jest.fn();
const mockCoursePars = jest.fn();
const mockDispute = jest.fn();
const mockMembers = jest.fn();
const mockEntryLogs = jest.fn();
const mockSetCourses = jest.fn();
let focusReload: (() => void) | undefined;

jest.mock("expo-router", () => {
  const React = require("react") as typeof import("react");
  return {
    router: {
      back: (...a: unknown[]) => mockBack(...a),
      canGoBack: () => true,
      push: (...a: unknown[]) => mockPush(...a),
    },
    useLocalSearchParams: () => ({ id: MATCH }),
    useFocusEffect: (cb: () => void | (() => void)) => {
      React.useEffect(() => {
        focusReload = () => {
          cb();
        };
        const cleanup = cb();
        return typeof cleanup === "function" ? cleanup : undefined;
      }, [cb]);
    },
  };
});

jest.mock("../../golfVenues/components/GolfVenueSheet", () => {
  const React = require("react") as typeof import("react");
  const { Pressable, Text } = require("react-native") as typeof import("react-native");
  return {
    GolfVenueSheet: ({ visible, onPick }: { visible: boolean; onPick: (pick: unknown) => void }) =>
      visible
        ? React.createElement(
            Pressable,
            {
              accessibilityRole: "button",
              accessibilityLabel: "골프장 고르기 확인",
              onPress: () =>
                onPick({
                  venue: {
                    id: "v1111111-1111-4111-8111-111111111111",
                    name: "솔빛레이크CC",
                    kind: "field",
                    sido: "세종",
                    sigungu: null,
                    holes_total: 27,
                    ownership: "대중제",
                    verified: true,
                    map_url: null,
                    courses: [],
                    club_used: false,
                  },
                  front: {
                    id: "3e4fe0c3-9488-46dd-bed9-6d2ac6ffa3bb",
                    name: "레이크",
                    holes: 9,
                    par: 36,
                  },
                  back: null,
                  combo: { label: "솔빛레이크CC · 레이크", holes: 9, par: 36 },
                }),
            },
            React.createElement(Text, null, "골프장 고르기 확인"),
          )
        : null,
  };
});

jest.mock("../../../lib/datetime", () => {
  const actual = jest.requireActual("../../../lib/datetime");
  return { ...actual, deviceTimeZone: () => "Asia/Seoul" };
});

jest.mock("../api", () => ({
  getMatch: (...a: unknown[]) => mockGetMatch(...a),
  listMatchParticipants: (...a: unknown[]) => mockParts(...a),
  listJokguSets: (...a: unknown[]) => mockSets(...a),
  getGolfRound: (...a: unknown[]) => mockGolfRound(...a),
  listGolfScores: (...a: unknown[]) => mockGolfScores(...a),
  getCourseHolePars: (...a: unknown[]) => mockCoursePars(...a),
  getOpenDispute: (...a: unknown[]) => mockDispute(...a),
  listMyGolfScoreEntryLogs: (...a: unknown[]) => mockEntryLogs(...a),
  setGolfRoundCourses: (...a: unknown[]) => mockSetCourses(...a),
  confirmMatch: jest.fn(),
  disputeMatch: jest.fn(),
  editConfirmedMatch: jest.fn(),
  editGolfScores: jest.fn(),
  voidMatch: jest.fn(),
}));

jest.mock("../../club/membersApi", () => ({
  listClubMembers: (...a: unknown[]) => mockMembers(...a),
}));

jest.mock("../../../lib/auth/AuthContext", () => ({
  useAuth: () => ({ user: { id: ME } }),
}));

async function renderScreen(role: "member" | "admin" | "owner" = "member") {
  useClubStore.setState({
    activeClubId: CLUB,
    clubs: [{ id: CLUB, name: "굿샷", sport: "golf", role, level: 1 }],
  });
  return render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <ThemeProvider>
        <MatchDetailScreen />
      </ThemeProvider>
    </SafeAreaProvider>,
  );
}

describe("SCR-204 경기 상세", () => {
  beforeAll(async () => {
    await setLocale("ko");
  });

  beforeEach(() => {
    mockBack.mockReset();
    mockPush.mockReset();
    mockGetMatch.mockReset();
    mockParts.mockReset().mockResolvedValue([]);
    mockSets.mockReset().mockResolvedValue([]);
    mockGolfRound.mockReset().mockResolvedValue(null);
    mockGolfScores.mockReset().mockResolvedValue([]);
    mockCoursePars.mockReset().mockResolvedValue({
      front: null,
      back: null,
      frontName: null,
      backName: null,
    });
    mockDispute.mockReset().mockResolvedValue(null);
    mockEntryLogs.mockReset().mockResolvedValue([]);
    mockSetCourses.mockReset().mockResolvedValue(MATCH);
    focusReload = undefined;
    mockMembers.mockReset().mockResolvedValue([
      { user_id: ME, role: "member", level: 1, is_facilitator: false, name: "김운영" },
      { user_id: U2, role: "member", level: 1, is_facilitator: false, name: "박정훈" },
    ]);
  });

  it("골프면 코스·타수·+/-·라운드 날짜를 보이고 족구 점수 형식은 숨긴다", async () => {
    mockGetMatch.mockResolvedValue({
      id: MATCH,
      club_id: CLUB,
      sport: "golf",
      status: "confirmed",
      played_at: "2026-12-19T22:30:00.000Z",
      entered_by: ME,
      auto_confirm_at: null,
      confirmed_at: "2026-12-19T23:00:00.000Z",
    });
    mockParts.mockResolvedValue([
      { match_id: MATCH, user_id: ME, side: 1, result: null },
      { match_id: MATCH, user_id: U2, side: 1, result: null },
    ]);
    mockGolfRound.mockResolvedValue({
      round_kind: "screen",
      course_name: "골프존 식사점",
      holes: 18,
      par: 72,
    });
    mockGolfScores.mockResolvedValue([
      { user_id: ME, gross: 90 },
      { user_id: U2, gross: 82 },
    ]);

    await renderScreen();
    // T-213 리프레시: 섹션 라벨(종류·날짜) · 코스 제목 · 큰 타수 · 동반자 줄
    expect(await screen.findByText("스크린 · 12월 20일 (일)")).toBeTruthy();
    expect(screen.getByRole("header", { name: "골프존 식사점" })).toBeTruthy();
    expect(screen.getByText("골프존 식사점 · 18홀 · 파 72")).toBeTruthy();
    expect(screen.getByText("확정")).toBeTruthy();
    expect(screen.getByText("나")).toBeTruthy();
    expect(screen.getByText("박정훈 82타 · +10")).toBeTruthy();
    expect(screen.getByText("나 90타 · +18")).toBeTruthy();
    expect(screen.getByLabelText("나, 90타, +18")).toBeTruthy();
    expect(screen.queryByText(/0 : 0/)).toBeNull();
    expect(screen.queryByText(/1팀/)).toBeNull();
    expect(screen.getByRole("button", { name: "뒤로" })).toBeTruthy();
  });

  it("족구면 세트 점수와 팀 인원을 보인다", async () => {
    mockGetMatch.mockResolvedValue({
      id: MATCH,
      club_id: CLUB,
      sport: "jokgu",
      status: "confirmed",
      played_at: "2026-12-19T22:30:00.000Z",
      entered_by: ME,
      auto_confirm_at: null,
      confirmed_at: null,
    });
    mockParts.mockResolvedValue([
      { match_id: MATCH, user_id: ME, side: 1, result: null },
      { match_id: MATCH, user_id: U2, side: 2, result: null },
    ]);
    mockSets.mockResolvedValue([
      { match_id: MATCH, set_no: 1, side1: 15, side2: 10 },
      { match_id: MATCH, set_no: 2, side1: 15, side2: 12 },
    ]);

    await renderScreen();
    expect(await screen.findByText("2 : 0")).toBeTruthy();
    expect(screen.getByText(/1팀 1명/)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "뒤로" }));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
  });

  it("필드 18홀 확정: 코스 파 조회 실패해도 전체 에러 배너 없이 합계·홀별 입력이 보인다", async () => {
    useClubStore.setState({
      activeClubId: CLUB,
      clubs: [{ id: CLUB, name: "굿샷", sport: "golf", role: "admin", level: 1 }],
    });
    mockGetMatch.mockResolvedValue({
      id: MATCH,
      club_id: CLUB,
      sport: "golf",
      status: "confirmed",
      played_at: "2026-12-19T22:30:00.000Z",
      entered_by: ME,
      auto_confirm_at: null,
      confirmed_at: "2026-12-19T23:00:00.000Z",
    });
    mockParts.mockResolvedValue([{ match_id: MATCH, user_id: ME, side: 1, result: null }]);
    mockGolfRound.mockResolvedValue({
      round_kind: "field",
      course_name: "세종레이캐슬골프&리조트 · 테스트A/테스트B",
      holes: 18,
      par: 72,
      front_course_id: "3e4fe0c3-9488-46dd-bed9-6d2ac6ffa3bb",
      back_course_id: "6a6532e6-718c-4bf3-8eac-02916dfad799",
    });
    mockGolfScores.mockResolvedValue([{ user_id: ME, gross: 88 }]);
    mockCoursePars.mockRejectedValue(new Error("course pars"));

    await render(
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 390, height: 844 },
          insets: { top: 0, left: 0, right: 0, bottom: 0 },
        }}
      >
        <ThemeProvider>
          <MatchDetailScreen />
        </ThemeProvider>
      </SafeAreaProvider>,
    );

    expect(
      await screen.findByRole("header", { name: "세종레이캐슬골프&리조트 · 테스트A/테스트B" }),
    ).toBeTruthy();
    expect(screen.getByText("필드 · 12월 20일 (일)")).toBeTruthy();
    expect(screen.queryByText("경기를 불러오지 못했어요")).toBeNull();
    expect(
      await screen.findByText("코스 파 정보를 불러오지 못했어요. 스코어는 그대로 볼 수 있어요"),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "홀별 입력하기" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "스코어카드 수정" })).toBeNull();
  });

  it("다른 사람이 내 스코어를 넣으면 입력한 사람과 시각을 보인다", async () => {
    mockGetMatch.mockResolvedValue({
      id: MATCH,
      club_id: CLUB,
      sport: "golf",
      status: "pending",
      played_at: "2026-12-19T22:30:00.000Z",
      entered_by: U2,
      auto_confirm_at: null,
      confirmed_at: null,
    });
    mockParts.mockResolvedValue([
      { match_id: MATCH, user_id: ME, side: 1, result: null },
      { match_id: MATCH, user_id: U2, side: 1, result: null },
    ]);
    mockGolfRound.mockResolvedValue({
      round_kind: "screen",
      course_name: "골프존",
      holes: 18,
      par: 72,
    });
    mockGolfScores.mockResolvedValue([
      { user_id: ME, gross: 90 },
      { user_id: U2, gross: 82 },
    ]);
    mockEntryLogs.mockResolvedValue([
      {
        id: "l1111111-1111-4111-8111-111111111111",
        target_user_id: ME,
        entered_by: U2,
        entered_by_name: "박정훈",
        before_gross: null,
        after_gross: 90,
        created_at: "2026-12-20T03:00:00.000Z",
      },
    ]);

    await renderScreen();
    expect(await screen.findByLabelText(/박정훈님이 입력함/)).toBeTruthy();
  });

  it("홀별 없으면 합계만 보이고 홀별 입력하기로 이동한다", async () => {
    mockGetMatch.mockResolvedValue({
      id: MATCH,
      club_id: CLUB,
      sport: "golf",
      status: "confirmed",
      played_at: "2026-12-19T22:30:00.000Z",
      entered_by: ME,
      auto_confirm_at: null,
      confirmed_at: "2026-12-19T23:00:00.000Z",
    });
    mockParts.mockResolvedValue([
      { match_id: MATCH, user_id: ME, side: 1, result: null },
      { match_id: MATCH, user_id: U2, side: 1, result: null },
    ]);
    mockGolfRound.mockResolvedValue({
      round_kind: "field",
      course_name: "세종레이캐슬",
      holes: 18,
      par: 72,
      hole_pars: null,
    });
    mockGolfScores.mockResolvedValue([
      { user_id: ME, gross: 90 },
      { user_id: U2, gross: 82 },
    ]);

    await renderScreen("admin");
    expect(await screen.findByRole("header", { name: "세종레이캐슬" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "홀별 입력하기" })).toBeTruthy();
    expect(screen.queryByRole("tab", { name: "내 스코어" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "홀별 입력하기" }));
    expect(mockPush).toHaveBeenCalledWith(`/match/${MATCH}/holes`);
  });

  it("홀별이 있으면 내 스코어·같은 조 세그먼트와 표를 보인다", async () => {
    const front = [4, 4, 3, 5, 4, 4, 3, 4, 5];
    const back = [4, 5, 3, 4, 4, 4, 3, 5, 4];
    const mine = [5, 4, 2, 7, 5, 4, 4, 5, 5, 4, 6, 3, 6, 5, 4, 4, 6, 4];
    const other = [4, 4, 2, 5, 5, 4, 3, 5, 5, 5, 5, 3, 4, 5, 4, 3, 6, 4];
    mockGetMatch.mockResolvedValue({
      id: MATCH,
      club_id: CLUB,
      sport: "golf",
      status: "confirmed",
      played_at: "2026-12-19T22:30:00.000Z",
      entered_by: ME,
      auto_confirm_at: null,
      confirmed_at: "2026-12-19T23:00:00.000Z",
    });
    mockParts.mockResolvedValue([
      { match_id: MATCH, user_id: ME, side: 1, result: null },
      { match_id: MATCH, user_id: U2, side: 1, result: null },
    ]);
    mockGolfRound.mockResolvedValue({
      round_kind: "field",
      course_name: "세종레이캐슬",
      holes: 18,
      par: 72,
      hole_pars: [...front, ...back],
      front_course_id: "3e4fe0c3-9488-46dd-bed9-6d2ac6ffa3bb",
      back_course_id: "6a6532e6-718c-4bf3-8eac-02916dfad799",
    });
    mockGolfScores.mockResolvedValue([
      { user_id: ME, gross: 83, hole_scores: mine },
      { user_id: U2, gross: 76, hole_scores: other },
    ]);
    mockCoursePars.mockResolvedValue({
      front,
      back,
      frontName: "레이크",
      backName: "캐슬",
    });

    await renderScreen("admin");
    expect(await screen.findByRole("tab", { name: "내 스코어" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "같은 조" })).toBeTruthy();
    expect(screen.getByLabelText("스코어 보기")).toBeTruthy();
    expect(screen.getByLabelText("레이크 OUT")).toBeTruthy();
    expect(screen.getByLabelText("캐슬 IN")).toBeTruthy();
    // 기본=내 스코어: 동반자 행 숨김
    expect(screen.queryByLabelText(/박정훈 1홀/)).toBeNull();
    expect(screen.getByLabelText(/나 1홀/)).toBeTruthy();

    await fireEvent.press(screen.getByRole("tab", { name: "같은 조" }));
    expect(await screen.findByLabelText(/박정훈 1홀/)).toBeTruthy();
    expect(
      screen.getAllByRole("button", { name: "스코어카드 수정" }).length,
    ).toBeGreaterThanOrEqual(1);
    expect(mockCoursePars).toHaveBeenCalledWith(
      "3e4fe0c3-9488-46dd-bed9-6d2ac6ffa3bb",
      "6a6532e6-718c-4bf3-8eac-02916dfad799",
      CLUB,
    );
  });

  it("스냅샷이 없고 코스 파도 없으면 회원에게 합계 입력 안내를 보인다", async () => {
    mockGetMatch.mockResolvedValue({
      id: MATCH,
      club_id: CLUB,
      sport: "golf",
      status: "confirmed",
      played_at: "2026-12-19T22:30:00.000Z",
      entered_by: ME,
      auto_confirm_at: null,
      confirmed_at: "2026-12-19T23:00:00.000Z",
    });
    mockParts.mockResolvedValue([{ match_id: MATCH, user_id: ME, side: 1, result: null }]);
    mockGolfRound.mockResolvedValue({
      round_kind: "field",
      course_name: "이름만 있는 코스",
      holes: 9,
      par: 36,
      hole_pars: null,
      front_course_id: "3e4fe0c3-9488-46dd-bed9-6d2ac6ffa3bb",
    });
    mockGolfScores.mockResolvedValue([{ user_id: ME, gross: 42 }]);
    mockCoursePars.mockResolvedValue({
      front: null,
      back: null,
      frontName: "동",
      backName: null,
    });

    await renderScreen("member");
    expect(
      await screen.findByText(
        "홀별 파가 없어요. 합계는 지금 넣을 수 있어요. 운영진에게 파 입력을 요청해 주세요",
      ),
    ).toBeTruthy();
  });

  it("파가 없으면 운영진 배너를 눌러 코스 홀 화면으로 간다", async () => {
    mockPush.mockReset();
    mockGetMatch.mockResolvedValue({
      id: MATCH,
      club_id: CLUB,
      sport: "golf",
      status: "confirmed",
      played_at: "2026-12-19T22:30:00.000Z",
      entered_by: ME,
      auto_confirm_at: null,
      confirmed_at: "2026-12-19T23:00:00.000Z",
    });
    mockParts.mockResolvedValue([{ match_id: MATCH, user_id: ME, side: 1, result: null }]);
    mockGolfRound.mockResolvedValue({
      round_kind: "field",
      course_name: "이름만 있는 코스",
      holes: 9,
      par: 36,
      hole_pars: null,
      front_course_id: "3e4fe0c3-9488-46dd-bed9-6d2ac6ffa3bb",
    });
    mockGolfScores.mockResolvedValue([{ user_id: ME, gross: 42 }]);
    mockCoursePars.mockResolvedValue({
      front: null,
      back: null,
      frontName: "동",
      backName: null,
    });

    await renderScreen("admin");
    await fireEvent.press(await screen.findByRole("button", { name: "코스 홀 정보 입력" }));
    expect(mockPush).toHaveBeenCalledWith(
      expect.stringContaining(`/club/course-setup?matchId=${MATCH}`),
    );
  });

  it("필드 라운드에 코스가 없으면 운영진이 코스를 고를 수 있다", async () => {
    mockGetMatch.mockResolvedValue({
      id: MATCH,
      club_id: CLUB,
      sport: "golf",
      status: "confirmed",
      played_at: "2026-12-19T22:30:00.000Z",
      entered_by: ME,
      auto_confirm_at: null,
      confirmed_at: "2026-12-19T23:00:00.000Z",
    });
    mockParts.mockResolvedValue([{ match_id: MATCH, user_id: ME, side: 1, result: null }]);
    mockGolfRound
      .mockResolvedValueOnce({
        round_kind: "field",
        course_name: "이름만 있는 코스",
        holes: 9,
        par: 36,
        hole_pars: null,
        front_course_id: null,
        back_course_id: null,
      })
      .mockResolvedValue({
        round_kind: "field",
        course_name: "이름만 있는 코스",
        holes: 9,
        par: 36,
        hole_pars: null,
        venue_id: "v1111111-1111-4111-8111-111111111111",
        front_course_id: "3e4fe0c3-9488-46dd-bed9-6d2ac6ffa3bb",
        back_course_id: null,
      });
    mockGolfScores.mockResolvedValue([{ user_id: ME, gross: 42 }]);
    mockCoursePars.mockResolvedValue({
      front: [3, 4, 5, 4, 3, 4, 5, 4, 4],
      back: null,
      frontName: "레이크",
      backName: null,
    });

    await renderScreen("admin");
    expect(
      await screen.findByText(
        "이 경기에 코스가 지정되지 않았어요. 골프장과 OUT·IN 코스를 골라 주세요",
      ),
    ).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "코스 선택" }));
    await fireEvent.press(screen.getByRole("button", { name: "골프장 고르기 확인" }));
    await waitFor(() => {
      expect(mockSetCourses).toHaveBeenCalledWith({
        matchId: MATCH,
        venueId: "v1111111-1111-4111-8111-111111111111",
        frontCourseId: "3e4fe0c3-9488-46dd-bed9-6d2ac6ffa3bb",
        backCourseId: null,
      });
    });
    await waitFor(() => {
      expect(mockGolfRound.mock.calls.length).toBeGreaterThanOrEqual(2);
    });
    expect(mockCoursePars).toHaveBeenCalledWith("3e4fe0c3-9488-46dd-bed9-6d2ac6ffa3bb", null, CLUB);
  });

  it("코스 홀 화면에서 돌아오면 포커스 재조회로 홀 파를 다시 읽는다", async () => {
    const overridePars = [3, 4, 5, 4, 3, 4, 5, 4, 4];
    mockGetMatch.mockResolvedValue({
      id: MATCH,
      club_id: CLUB,
      sport: "golf",
      status: "confirmed",
      played_at: "2026-12-19T22:30:00.000Z",
      entered_by: ME,
      auto_confirm_at: null,
      confirmed_at: "2026-12-19T23:00:00.000Z",
    });
    mockParts.mockResolvedValue([{ match_id: MATCH, user_id: ME, side: 1, result: null }]);
    mockGolfRound.mockResolvedValue({
      round_kind: "field",
      course_name: "이름만 있는 코스",
      holes: 9,
      par: 36,
      hole_pars: null,
      front_course_id: "3e4fe0c3-9488-46dd-bed9-6d2ac6ffa3bb",
    });
    mockGolfScores.mockResolvedValue([
      { user_id: ME, gross: 42, hole_scores: [4, 4, 4, 4, 4, 4, 4, 4, 10] },
    ]);
    mockCoursePars.mockResolvedValue({
      front: null,
      back: null,
      frontName: "레이크",
      backName: null,
    });

    await renderScreen("admin");
    expect(await screen.findByRole("button", { name: "코스 홀 정보 입력" })).toBeTruthy();
    const callsAfterFirst = mockCoursePars.mock.calls.length;
    mockCoursePars.mockResolvedValue({
      front: overridePars,
      back: null,
      frontName: "레이크",
      backName: null,
    });
    expect(focusReload).toEqual(expect.any(Function));
    await act(async () => {
      focusReload?.();
    });
    await waitFor(() => {
      expect(mockCoursePars.mock.calls.length).toBeGreaterThan(callsAfterFirst);
    });
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "코스 홀 정보 입력" })).toBeNull();
    });
    expect(screen.getByLabelText("레이크 OUT")).toBeTruthy();
    expect(screen.getByLabelText(/나 1홀/)).toBeTruthy();
  });

  it("경기 본체 로드 실패 시에만 전체 에러 배너를 보인다", async () => {
    mockGetMatch.mockRejectedValue(new Error("gone"));
    await renderScreen();
    expect(await screen.findByText("경기를 불러오지 못했어요")).toBeTruthy();
  });
});
