import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { setLocale } from "../../../lib/i18n";
import { ThemeProvider } from "../../../ui/theme";
import { useClubStore } from "../../club/clubStore";
import { HoleByHoleScreen } from "../screens/HoleByHoleScreen";

const MATCH = "m1111111-1111-4111-8111-111111111111";
const CLUB = "c1111111-1111-4111-8111-111111111111";
const ME = "a0000000-0000-4000-8000-000000000001";
const U2 = "a0000000-0000-4000-8000-000000000002";
const FRONT = "3e4fe0c3-9488-46dd-bed9-6d2ac6ffa3bb";

const EVENT = "e1111111-1111-4111-8111-111111111111";
const mockGetMatch = jest.fn();
const mockGolfRound = jest.fn();
const mockCoursePars = jest.fn();
const mockGolfScores = jest.fn();
const mockParts = jest.fn();
const mockMembers = jest.fn();
const mockEdit = jest.fn();
const mockEnqueue = jest.fn();
const mockRemove = jest.fn();
const mockFlush = jest.fn();
const mockOcrEnabled = jest.fn();
const mockOcrGroup = jest.fn();
const mockPickImages = jest.fn();
const mockPrepareOcr = jest.fn();
const mockRecognizeOcr = jest.fn();

const mockPush = jest.fn();
const mockReplace = jest.fn();

let focusReload: (() => void) | undefined;

jest.mock("expo-router", () => {
  const React = require("react") as typeof import("react");
  return {
    router: {
      replace: (...a: unknown[]) => mockReplace(...a),
      push: (...a: unknown[]) => mockPush(...a),
      canGoBack: () => true,
      back: jest.fn(),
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

jest.mock("../../../lib/auth/AuthContext", () => ({
  useAuth: () => ({ user: { id: ME } }),
}));

jest.mock("../../../lib/platform", () => {
  const actual = jest.requireActual("../../../lib/platform") as Record<string, unknown>;
  return {
    ...actual,
    useOnline: () => ({ isOnline: true }),
    imagePicker: { pickImages: (...a: unknown[]) => mockPickImages(...a) },
  };
});

jest.mock("../../sync/appOutbox", () => ({
  useAppOutbox: () => ({
    enqueue: (...a: unknown[]) => mockEnqueue(...a),
    outbox: { remove: (...a: unknown[]) => mockRemove(...a) },
    flush: (...a: unknown[]) => mockFlush(...a),
  }),
}));

jest.mock("../api", () => ({
  getMatch: (...a: unknown[]) => mockGetMatch(...a),
  getGolfRound: (...a: unknown[]) => mockGolfRound(...a),
  getCourseHolePars: (...a: unknown[]) => mockCoursePars(...a),
  listGolfScores: (...a: unknown[]) => mockGolfScores(...a),
  listMatchParticipants: (...a: unknown[]) => mockParts(...a),
  editGolfScores: (...a: unknown[]) => mockEdit(...a),
  getMemberScorecardOcrEnabled: (...a: unknown[]) => mockOcrEnabled(...a),
  listMemberOcrGroup: (...a: unknown[]) => mockOcrGroup(...a),
}));

jest.mock("../../club/membersApi", () => ({
  listClubMembers: (...a: unknown[]) => mockMembers(...a),
}));

jest.mock("../../tournament/ocrQualityPrefs", () => ({
  loadOcrQualityOption: async () => "standard",
  saveOcrQualityOption: jest.fn(async () => {}),
}));

jest.mock("../../tournament/scorecardOcrApi", () => {
  const actual = jest.requireActual("../../tournament/scorecardOcrApi") as Record<string, unknown>;
  return {
    ...actual,
    prepareOcrImage: (...a: unknown[]) => mockPrepareOcr(...a),
    recognizeScorecardPhotos: (...a: unknown[]) => mockRecognizeOcr(...a),
  };
});

const PARS9 = [4, 4, 3, 5, 4, 4, 3, 4, 5];

async function renderScreen(role: "member" | "admin" = "member") {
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
        <HoleByHoleScreen />
      </ThemeProvider>
    </SafeAreaProvider>,
  );
}

describe("CLU-180 홀별 입력", () => {
  beforeAll(async () => {
    await setLocale("ko");
  });

  beforeEach(() => {
    jest.useFakeTimers();
    mockGetMatch.mockReset();
    mockGolfRound.mockReset();
    mockCoursePars.mockReset();
    mockGolfScores.mockReset();
    mockParts.mockReset();
    mockMembers.mockReset();
    mockEdit.mockReset().mockResolvedValue(undefined);
    mockEnqueue.mockReset().mockResolvedValue({ id: "k" });
    mockRemove.mockReset().mockResolvedValue(undefined);
    mockFlush.mockReset().mockResolvedValue(undefined);
    mockOcrEnabled.mockReset().mockResolvedValue(true);
    mockOcrGroup.mockReset().mockResolvedValue({
      clubId: CLUB,
      enabled: true,
      attendees: [
        { user_id: ME, name: "김운영" },
        { user_id: U2, name: "박정훈" },
      ],
    });
    mockPickImages.mockReset();
    mockPrepareOcr.mockReset().mockResolvedValue({
      mime: "image/jpeg",
      data_base64: "aaaa",
      sha256: "sha",
    });
    mockRecognizeOcr.mockReset();
    focusReload = undefined;
    mockMembers.mockResolvedValue([
      { user_id: ME, role: "member", level: 1, is_facilitator: false, name: "김운영" },
      { user_id: U2, role: "member", level: 1, is_facilitator: false, name: "박정훈" },
    ]);
    mockParts.mockResolvedValue([
      { match_id: MATCH, user_id: ME, side: 1, result: null },
      { match_id: MATCH, user_id: U2, side: 1, result: null },
    ]);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("파가 없으면 회원에게 합계 입력 안내를 보인다", async () => {
    mockGetMatch.mockResolvedValue({
      id: MATCH,
      club_id: CLUB,
      sport: "golf",
      status: "pending",
      played_at: "2026-12-19T22:30:00.000Z",
      entered_by: ME,
      auto_confirm_at: null,
      confirmed_at: null,
    });
    mockGolfRound.mockResolvedValue({
      round_kind: "field",
      course_name: "이름만 코스",
      holes: 9,
      par: 36,
      hole_pars: null,
      front_course_id: FRONT,
    });
    mockGolfScores.mockResolvedValue([{ user_id: ME, gross: 42 }]);
    mockCoursePars.mockResolvedValue({
      front: null,
      back: null,
      frontName: null,
      backName: null,
    });

    await renderScreen("member");
    expect(await screen.findByRole("header", { name: "홀별 입력" })).toBeTruthy();
    expect(
      screen.getByText(
        "홀별 파가 없어요. 합계는 지금 넣을 수 있어요. 운영진에게 파 입력을 요청해 주세요",
      ),
    ).toBeTruthy();
    expect(
      screen.getByText("합계는 지금 넣을 수 있어요. 홀별은 운영진이 파를 넣은 뒤에 가능해요"),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "경기 상세로" })).toBeTruthy();
  });

  it("코스가 없으면 운영진에게 경기 상세에서 코스를 고르라고 안내한다", async () => {
    mockReplace.mockReset();
    mockGetMatch.mockResolvedValue({
      id: MATCH,
      club_id: CLUB,
      sport: "golf",
      status: "pending",
      played_at: "2026-12-19T22:30:00.000Z",
      entered_by: ME,
      auto_confirm_at: null,
      confirmed_at: null,
    });
    mockGolfRound.mockResolvedValue({
      round_kind: "field",
      course_name: "이름만 코스",
      holes: 9,
      par: 36,
      hole_pars: null,
      front_course_id: null,
      back_course_id: null,
    });
    mockGolfScores.mockResolvedValue([{ user_id: ME, gross: 42 }]);
    mockCoursePars.mockResolvedValue({
      front: null,
      back: null,
      frontName: null,
      backName: null,
    });

    await renderScreen("admin");
    expect(
      await screen.findByText("홀별 입력을 쓰려면 경기 상세에서 코스를 먼저 골라 주세요"),
    ).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "경기 상세로" }));
    expect(mockReplace).toHaveBeenCalledWith(`/match/${MATCH}`);
  });

  it("코스 홀 저장 뒤 포커스 재조회로 홀 입력 화면이 열린다", async () => {
    mockGetMatch.mockResolvedValue({
      id: MATCH,
      club_id: CLUB,
      sport: "golf",
      status: "pending",
      played_at: "2026-12-19T22:30:00.000Z",
      entered_by: ME,
      auto_confirm_at: null,
      confirmed_at: null,
    });
    mockGolfRound.mockResolvedValue({
      round_kind: "field",
      course_name: "이름만 코스",
      holes: 9,
      par: 36,
      hole_pars: null,
      front_course_id: FRONT,
    });
    mockGolfScores.mockResolvedValue([{ user_id: ME, gross: 42 }]);
    mockCoursePars.mockResolvedValue({
      front: null,
      back: null,
      frontName: null,
      backName: null,
    });

    await renderScreen("admin");
    expect(
      await screen.findByText("홀별 입력을 쓰려면 먼저 코스 홀 정보를 넣어 주세요"),
    ).toBeTruthy();
    mockCoursePars.mockResolvedValue({
      front: PARS9,
      back: null,
      frontName: "레이크",
      backName: null,
    });
    expect(focusReload).toEqual(expect.any(Function));
    await act(async () => {
      focusReload?.();
    });
    expect(await screen.findByRole("header", { name: "1홀" })).toBeTruthy();
  });

  it("파가 없으면 운영진에게 코스 홀 정보 입력을 안내한다", async () => {
    mockPush.mockReset();
    mockGetMatch.mockResolvedValue({
      id: MATCH,
      club_id: CLUB,
      sport: "golf",
      status: "pending",
      played_at: "2026-12-19T22:30:00.000Z",
      entered_by: ME,
      auto_confirm_at: null,
      confirmed_at: null,
    });
    mockGolfRound.mockResolvedValue({
      round_kind: "field",
      course_name: "이름만 코스",
      holes: 9,
      par: 36,
      hole_pars: null,
      front_course_id: FRONT,
    });
    mockGolfScores.mockResolvedValue([{ user_id: ME, gross: 42 }]);
    mockCoursePars.mockResolvedValue({
      front: null,
      back: null,
      frontName: null,
      backName: null,
    });

    await renderScreen("admin");
    expect(
      await screen.findByText("홀별 입력을 쓰려면 먼저 코스 홀 정보를 넣어 주세요"),
    ).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "코스 홀 정보 입력" }));
    expect(mockPush).toHaveBeenCalledWith(
      expect.stringContaining(`/club/course-setup?matchId=${MATCH}`),
    );
  });

  it("홀 스트립·플레이어 카드·빠른 버튼으로 타수를 바꾸고 자동 저장한다", async () => {
    const mine = [4, 4, 3, 5, 4, 4, 3, 4, 5];
    mockGetMatch.mockResolvedValue({
      id: MATCH,
      club_id: CLUB,
      sport: "golf",
      status: "pending",
      played_at: "2026-12-19T22:30:00.000Z",
      entered_by: ME,
      auto_confirm_at: null,
      confirmed_at: null,
    });
    mockGolfRound.mockResolvedValue({
      round_kind: "field",
      course_name: "레이크",
      holes: 9,
      par: 36,
      hole_pars: PARS9,
      front_course_id: FRONT,
    });
    mockGolfScores.mockResolvedValue([
      { user_id: ME, gross: 36, hole_scores: mine },
      { user_id: U2, gross: 40, hole_scores: [5, 5, 4, 5, 4, 5, 4, 4, 4] },
    ]);
    mockCoursePars.mockResolvedValue({
      front: PARS9,
      back: null,
      frontName: "레이크",
      backName: null,
    });

    await renderScreen();
    expect(await screen.findByRole("tab", { name: "1홀" })).toBeTruthy();
    expect(screen.getByRole("header", { name: "1홀" })).toBeTruthy();
    expect(screen.getByLabelText("나 타수")).toBeTruthy();
    expect(screen.getByLabelText("박정훈 타수")).toBeTruthy();

    await fireEvent.press(screen.getByRole("button", { name: "나 버디" }));
    expect(screen.getByLabelText("나 3타")).toBeTruthy();

    await act(async () => {
      jest.advanceTimersByTime(500);
    });
    await waitFor(() => expect(mockEdit).toHaveBeenCalled());
    const scores = mockEdit.mock.calls[0]![1] as {
      user_id: string;
      gross: number;
      hole_scores: number[];
    }[];
    const meRow = scores.find((s) => s.user_id === ME)!;
    expect(meRow.hole_scores[0]).toBe(3);
    expect(meRow.gross).toBe(35);

    await fireEvent.press(screen.getByRole("tab", { name: "3홀" }));
    expect(screen.getByRole("header", { name: "3홀" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "다음 홀" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "이전 홀" })).toBeTruthy();
  });

  it("합계만 있던 기록은 홀 합이 맞을 때까지 저장하지 않는다", async () => {
    mockGetMatch.mockResolvedValue({
      id: MATCH,
      club_id: CLUB,
      sport: "golf",
      status: "pending",
      played_at: "2026-12-19T22:30:00.000Z",
      entered_by: ME,
      auto_confirm_at: null,
      confirmed_at: null,
    });
    mockGolfRound.mockResolvedValue({
      round_kind: "field",
      course_name: "레이크",
      holes: 9,
      par: 36,
      hole_pars: PARS9,
      front_course_id: FRONT,
    });
    mockGolfScores.mockResolvedValue([{ user_id: ME, gross: 40 }]);
    mockCoursePars.mockResolvedValue({
      front: PARS9,
      back: null,
      frontName: "레이크",
      backName: null,
    });

    await renderScreen();
    expect(await screen.findByText("홀 합이 기록된 합계와 달라요. 맞춰 주세요")).toBeTruthy();

    await fireEvent.press(screen.getByRole("button", { name: "나 1타 더하기" }));
    await act(async () => {
      jest.advanceTimersByTime(500);
    });
    expect(mockEdit).not.toHaveBeenCalled();
  });

  it("사진으로 입력 → 이름 연결 → 홀에 채우고 저장한다", async () => {
    const mine = [4, 4, 3, 5, 4, 4, 3, 4, 5];
    mockGetMatch.mockResolvedValue({
      id: MATCH,
      club_id: CLUB,
      sport: "golf",
      status: "pending",
      played_at: "2026-12-19T22:30:00.000Z",
      entered_by: ME,
      auto_confirm_at: null,
      confirmed_at: null,
      event_id: EVENT,
    });
    mockGolfRound.mockResolvedValue({
      round_kind: "field",
      course_name: "레이크",
      holes: 9,
      par: 36,
      hole_pars: PARS9,
      front_course_id: FRONT,
    });
    mockGolfScores.mockResolvedValue([
      { user_id: ME, gross: 36, hole_scores: mine },
      { user_id: U2, gross: 40, hole_scores: [5, 5, 4, 5, 4, 5, 4, 4, 4] },
    ]);
    mockCoursePars.mockResolvedValue({
      front: PARS9,
      back: null,
      frontName: "레이크",
      backName: null,
    });
    const blob = {
      arrayBuffer: async () => new ArrayBuffer(8),
    } as Blob;
    mockPickImages.mockResolvedValue([
      { clientId: "c1", mime: "image/jpeg", source: blob, name: "card.jpg" },
    ]);
    mockRecognizeOcr.mockResolvedValue({
      rows: [
        {
          name: "김민수",
          holes: [5, 5, 4, 5, 4, 4, 3, 4, 5],
          confidence: { name: 0.9, holes: [0.9, 0.9, 0.5, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9] },
        },
      ],
      remaining: 2,
    });

    await renderScreen();
    expect(await screen.findByRole("button", { name: "사진으로 입력" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "사진으로 입력" }));

    expect(await screen.findByRole("header", { name: "누구 스코어예요?" })).toBeTruthy();
    expect(screen.getByText(/김민수/)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "나" }));

    await waitFor(() => expect(mockRecognizeOcr).toHaveBeenCalled());
    expect(mockRecognizeOcr.mock.calls[0]![0]).toMatchObject({ mode: "member", eventId: EVENT });

    await act(async () => {
      jest.advanceTimersByTime(500);
    });
    await waitFor(() => expect(mockEdit).toHaveBeenCalled());
    const scores = mockEdit.mock.calls[0]![1] as { user_id: string; hole_scores: number[] }[];
    const meRow = scores.find((s) => s.user_id === ME)!;
    expect(meRow.hole_scores[0]).toBe(5);
  });

  it("설정이 꺼지면 사진으로 입력 버튼을 숨긴다", async () => {
    mockOcrEnabled.mockResolvedValue(false);
    mockGetMatch.mockResolvedValue({
      id: MATCH,
      club_id: CLUB,
      sport: "golf",
      status: "pending",
      played_at: "2026-12-19T22:30:00.000Z",
      entered_by: ME,
      auto_confirm_at: null,
      confirmed_at: null,
      event_id: EVENT,
    });
    mockGolfRound.mockResolvedValue({
      round_kind: "field",
      course_name: "레이크",
      holes: 9,
      par: 36,
      hole_pars: PARS9,
      front_course_id: FRONT,
    });
    mockGolfScores.mockResolvedValue([{ user_id: ME, gross: 36, hole_scores: PARS9 }]);
    mockCoursePars.mockResolvedValue({
      front: PARS9,
      back: null,
      frontName: "레이크",
      backName: null,
    });

    await renderScreen();
    expect(await screen.findByRole("tab", { name: "1홀" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "사진으로 입력" })).toBeNull();
  });
});
