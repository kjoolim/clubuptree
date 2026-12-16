import { fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { Linking } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { setLocale } from "../../../lib/i18n";
import { ThemeProvider } from "../../../ui/theme";
import { useClubStore } from "../../club/clubStore";
import { EventDetailScreen } from "../screens/EventDetailScreen";

const CLUB = "c1111111-1111-4111-8111-111111111111";
const EVENT = "e1111111-1111-4111-8111-111111111111";
const NOW = Date.parse("2026-12-10T00:00:00Z");

const mockGet = jest.fn();
const mockSubmitRsvp = jest.fn();
const mockCanMake = jest.fn();
const mockPush = jest.fn();
const mockShareText = jest.fn();
const mockCancel = jest.fn();
const mockListScope = jest.fn();
let mockOnline = true;

jest.mock("expo-router", () => {
  const React = require("react") as typeof import("react");
  return {
    router: {
      push: (...args: unknown[]) => mockPush(...args),
      back: jest.fn(),
      canGoBack: () => true,
      replace: jest.fn(),
    },
    useLocalSearchParams: () => ({ id: "e1111111-1111-4111-8111-111111111111" }),
    // Expo Router 스택 복귀와 같이, 콜백이 바뀌면 다시 불러온다
    useFocusEffect: (cb: () => void | (() => void)) => {
      React.useEffect(() => {
        const cleanup = cb();
        return typeof cleanup === "function" ? cleanup : undefined;
      }, [cb]);
    },
  };
});

const mockCanManage = jest.fn();
const mockListRoster = jest.fn();
const mockSetMember = jest.fn();

jest.mock("../rsvpApi", () => ({
  getEventDetail: (...args: unknown[]) => mockGet(...args),
  subscribeEventRsvps: () => () => undefined,
  canManageAttendance: (...args: unknown[]) => mockCanManage(...args),
  listEventRsvpRoster: (...args: unknown[]) => mockListRoster(...args),
  setMemberRsvp: (...args: unknown[]) => mockSetMember(...args),
}));

jest.mock("../submitRsvp", () => ({
  submitRsvpViaOutbox: (...args: unknown[]) => mockSubmitRsvp(...args),
}));

jest.mock("../../sync/appOutbox", () => ({
  useAppOutbox: () => ({
    enqueue: jest.fn(),
    outbox: { remove: jest.fn() },
    flush: jest.fn().mockResolvedValue(undefined),
  }),
}));

jest.mock("../../../lib/platform", () => ({
  useOnline: () => ({ isOnline: mockOnline, isOffline: !mockOnline }),
}));

jest.mock("../api", () => ({
  cancelEvent: (...args: unknown[]) => mockCancel(...args),
  listScopeEvents: (...args: unknown[]) => mockListScope(...args),
}));

jest.mock("../../teams/api", () => ({
  canMakeTeams: (...args: unknown[]) => mockCanMake(...args),
}));

jest.mock("../../../lib/platform/shareImage", () => ({
  shareText: (...args: unknown[]) => mockShareText(...args),
}));

jest.mock("../../../lib/env", () => ({
  getSiteUrl: () => "https://app.test",
  getWebSiteUrl: () => "https://web.test",
}));

jest.mock("../../../lib/datetime", () => ({
  ...jest.requireActual("../../../lib/datetime"),
  deviceTimeZone: () => "Asia/Seoul",
}));

jest.mock("../../install/installPromptStorage", () => ({
  noteFirstRsvpCompleted: jest.fn().mockResolvedValue(undefined),
}));

jest.mock("../rsvpBarPrefs", () => ({
  loadRsvpBarPrefs: jest.fn(async () => ({ hidden: false })),
  saveRsvpBarPrefs: jest.fn(async () => undefined),
  DEFAULT_RSVP_BAR_PREFS: { hidden: false },
}));

const mockListItems = jest.fn();
const mockListItemRsvps = jest.fn();
const mockSetItemRsvp = jest.fn();

jest.mock("../../settlement/api", () => ({
  getClubLateCancelSettings: jest.fn(async () => null),
  getClubSettlementSettings: jest.fn(async () => null),
  getEventPrepaidDetail: jest.fn(async () => null),
  requestLateCancelSubstitute: jest.fn(),
  listEventItems: (...args: unknown[]) => mockListItems(...args),
  listEventItemRsvps: (...args: unknown[]) => mockListItemRsvps(...args),
  setMemberItemRsvp: (...args: unknown[]) => mockSetItemRsvp(...args),
}));

const NAMES = [
  "민수",
  "성민",
  "정훈",
  "도윤",
  "현우",
  "지호",
  "태영",
  "준서",
  "상철",
  "영수",
  "동현",
  "재원",
];
const going = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    user_id: `a0000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`,
    name: NAMES[i % NAMES.length]! + (i >= NAMES.length ? String(i) : ""),
  }));

function detail(over: Record<string, unknown> = {}, event: Record<string, unknown> = {}) {
  return {
    event: {
      id: EVENT,
      club_id: CLUB,
      title: "토요일 정기 모임",
      starts_at: "2026-12-12T06:00:00.000Z",
      ends_at: "2026-12-12T09:00:00.000Z",
      place_name: "위시티 체육공원 족구장 A",
      place_url: "https://map.example/abc",
      capacity: 16,
      rsvp_deadline: "2026-12-11T09:00:00.000Z",
      kind: "regular",
      ...event,
    },
    my_rsvp: null,
    going: going(12),
    going_count: 12,
    waitlist_count: 0,
    maybe_count: 3,
    not_going_count: 5,
    facilitators: [{ user_id: "a0000000-0000-4000-8000-000000000002", name: "이성민" }],
    team_sheet_status: "final",
    ...over,
  };
}

function setClub(sport: "golf" | "jokgu", role: "owner" | "member" = "member") {
  useClubStore.setState({
    activeClubId: CLUB,
    clubs: [{ id: CLUB, name: "위시티 족구회", sport, role, level: 1 }],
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
        <EventDetailScreen />
      </ThemeProvider>
    </SafeAreaProvider>,
  );
  await screen.findByText("토요일 정기 모임");
  // 응답 바 prefs 로드 후 버튼·칩이 뜬다 (이벤트 기반 대기)
  // #181 명부 행 a11y({{name}} 참석 여부)와 구분 — exact
  await screen.findByLabelText("참석 여부", { exact: true });
}

describe("TC-APP-EV-01 SCR-102 EventDetailScreen (T-021a)", () => {
  beforeAll(async () => {
    await setLocale("ko");
  });

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Date, "now").mockReturnValue(NOW);
    mockOnline = true;
    setClub("jokgu");
    mockCanMake.mockResolvedValue(false);
    mockCanManage.mockResolvedValue(false);
    mockListRoster.mockResolvedValue([]);
    mockSetMember.mockResolvedValue({ status: "going", waitlist_pos: null });
    mockGet.mockResolvedValue(detail());
    mockShareText.mockResolvedValue("copied");
    mockListItems.mockResolvedValue([]);
    mockListItemRsvps.mockResolvedValue([]);
    mockSetItemRsvp.mockResolvedValue(undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("리프레시 순서: 상단 바 → 유형·제목 → 정보 3행 → 참석 6열 → 도구 → 하단 응답", async () => {
    await renderScreen();
    expect(screen.getByRole("header", { name: "일정" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "뒤로" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "카카오톡으로 공유" })).toBeTruthy();
    expect(screen.getByText("정기 모임")).toBeTruthy();
    expect(screen.getByRole("header", { name: "토요일 정기 모임" })).toBeTruthy();

    expect(screen.getByText("12월 12일 (토) 오후 3:00 – 6:00")).toBeTruthy();
    expect(screen.getByText("위시티 체육공원 족구장 A")).toBeTruthy();
    expect(screen.getByText("응답 마감 12월 11일 (금) 오후 6:00")).toBeTruthy();
    expect(screen.getByText("진행자 이성민")).toBeTruthy();
    expect(screen.getByRole("button", { name: "편짜기 보기" })).toBeTruthy();

    expect(screen.getByRole("text", { name: "참석 12명 · 정원 16명" })).toBeTruthy();
    expect(screen.queryByRole("text", { name: /\/ 16명/ })).toBeNull();
    expect(screen.getByText("미정 3 · 불참 5")).toBeTruthy();
    expect(screen.getByRole("progressbar", { name: "참석 12명, 정원 16명" })).toBeTruthy();
    const grid = screen.getByLabelText("참석자");
    expect(within(grid).getByText("민", { includeHiddenElements: true })).toBeTruthy();
    expect(within(grid).getByText("재원")).toBeTruthy();
    expect(screen.queryByText(/명 더 보기/)).toBeNull();

    for (const name of ["참석", "불참", "미정"]) {
      expect(screen.getByRole("button", { name, selected: false })).toBeTruthy();
    }
  });

  it("지도를 누르면 지도 링크를 연다", async () => {
    const open = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
    await renderScreen();
    await fireEvent.press(screen.getByRole("button", { name: "지도" }));
    expect(open).toHaveBeenCalledWith("https://map.example/abc");
  });

  it("참석을 누르면 고른 버튼이 표시되고 결과 문장이 나온다", async () => {
    mockSubmitRsvp.mockResolvedValue({
      outcome: "sent",
      result: { status: "going", waitlist_pos: null },
    });
    await renderScreen();
    mockGet.mockResolvedValue(
      detail({ my_rsvp: { status: "going", waitlist_pos: null }, going_count: 13 }),
    );
    await fireEvent.press(screen.getByRole("button", { name: "참석" }));
    await waitFor(() =>
      expect(mockSubmitRsvp).toHaveBeenCalledWith(
        expect.objectContaining({ eventId: EVENT, status: "going", isOnline: true }),
      ),
    );
    expect(await screen.findByLabelText("참석으로 응답했어요 · +5 XP")).toBeTruthy();
    expect(screen.getByRole("button", { name: "참석", selected: true })).toBeTruthy();
  });

  it("서버가 거절하면 되돌리고 오류를 보여 준다", async () => {
    mockSubmitRsvp.mockResolvedValue({ outcome: "rejected" });
    await renderScreen();
    await fireEvent.press(screen.getByRole("button", { name: "불참" }));
    await screen.findByText("참석 응답을 저장하지 못했어요");
    expect(screen.queryByLabelText("불참으로 응답했어요 · +5 XP")).toBeNull();
  });

  it("오프라인·일시 실패면 낙관을 유지하고 대기 안내를 보여 준다 (T-021c)", async () => {
    mockOnline = false;
    mockSubmitRsvp.mockResolvedValue({ outcome: "queued" });
    await renderScreen();
    await fireEvent.press(screen.getByRole("button", { name: "참석" }));
    await screen.findByText("연결되면 응답을 보낼게요");
    expect(screen.getByRole("button", { name: "참석", selected: true })).toBeTruthy();
    expect(screen.getByLabelText("참석으로 응답했어요 · +5 XP")).toBeTruthy();
  });

  it("정원이 차서 대기면 순번을 알려 준다", async () => {
    mockGet.mockResolvedValue(
      detail({ my_rsvp: { status: "waitlist", waitlist_pos: 3 }, waitlist_count: 3 }),
    );
    await renderScreen();
    expect(screen.getByText("정원이 차서 대기 3번째예요")).toBeTruthy();
    expect(screen.getByText("대기 3명")).toBeTruthy();
  });

  it("마감이 지나면 응답 버튼을 막고 마감 문장을 보여 준다", async () => {
    jest.spyOn(Date, "now").mockReturnValue(Date.parse("2026-12-11T10:00:00Z"));
    await renderScreen();
    expect(screen.getByText("응답 마감됨 · 12월 11일 (금) 오후 6:00")).toBeTruthy();
    expect(screen.getByText("응답이 마감됐어요")).toBeTruthy();
    expect(screen.getByRole("button", { name: "참석" })).toBeDisabled();
  });

  it("정원이 없으면 참석 인원만 보이고 진행 막대가 없으며, 12명 넘으면 더 보기로 펼친다", async () => {
    mockGet.mockResolvedValue(detail({ going: going(15), going_count: 15 }, { capacity: null }));
    await renderScreen();
    expect(screen.getByRole("text", { name: "참석 15명" })).toBeTruthy();
    expect(screen.queryByRole("text", { name: /정원/ })).toBeNull();
    expect(screen.queryByText(" · 정원 없음")).toBeNull();
    expect(screen.queryByRole("progressbar")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "+3명 더 보기" }));
    expect(screen.getByText("정훈14")).toBeTruthy();
    expect(screen.getByRole("button", { name: "접기" })).toBeTruthy();
  });

  it("카톡 공유: 공유 시트가 없으면 글을 복사했다고 알려 준다", async () => {
    await renderScreen();
    await fireEvent.press(screen.getByRole("button", { name: "카카오톡으로 공유" }));
    await screen.findByText("글을 복사했어요. 단톡방에 붙여 넣으세요");
    const [title, text] = mockShareText.mock.calls[0] as [string, string];
    expect(title).toBe("토요일 정기 모임");
    expect(text).toContain("[위시티 족구회] 토요일 정기 모임");
    expect(text).toContain("12월 12일 (토) 오후 3:00 – 6:00");
    expect(text).toContain(`https://web.test/e/${EVENT}`);
    expect(mockShareText.mock.calls[0][2]).toBe(`https://web.test/e/${EVENT}`);
  });

  it("족구 회원은 편성이 확정되기 전이면 편짜기 보기가 없고 QR로 출석만 보인다", async () => {
    mockGet.mockResolvedValue(detail({ team_sheet_status: "editing" }));
    await renderScreen();
    expect(screen.queryByRole("button", { name: "편짜기 보기" })).toBeNull();
    expect(screen.queryByRole("button", { name: "일정 수정" })).toBeNull();
    expect(screen.queryByRole("button", { name: "출석 체크" })).toBeNull();
    expect(screen.getByRole("button", { name: "QR로 출석" })).toBeTruthy();
  });

  it("회원이 QR로 출석을 누르면 /scan으로 간다 (T-022a)", async () => {
    await renderScreen();
    await fireEvent.press(screen.getByRole("button", { name: "QR로 출석" }));
    expect(mockPush).toHaveBeenCalledWith("/scan");
  });

  it("운영진은 출석 체크와 QR로 출석이 함께 보인다", async () => {
    setClub("jokgu", "owner");
    await renderScreen();
    expect(screen.getByRole("button", { name: "출석 체크" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "QR로 출석" })).toBeTruthy();
  });

  it("족구 확정 편성은 편짜기 보기로 들어간다", async () => {
    await renderScreen();
    await fireEvent.press(screen.getByRole("button", { name: "편짜기 보기" }));
    expect(mockPush).toHaveBeenCalledWith(`/event/${EVENT}/teams`);
  });

  it("골프 권한자는 조편성 하기만 보고, 편짜기는 보이지 않는다", async () => {
    setClub("golf", "owner");
    mockCanMake.mockResolvedValue(true);
    await renderScreen();
    const button = await screen.findByRole("button", { name: "조편성 하기" });
    expect(screen.queryByRole("button", { name: /편짜기/ })).toBeNull();
    await fireEvent.press(button);
    expect(mockPush).toHaveBeenCalledWith(`/event/${EVENT}/groups`);
  });

  it("골프 회원은 확정된 조편성에서 내 조 보기", async () => {
    setClub("golf");
    await renderScreen();
    expect(screen.getByRole("button", { name: "내 조 보기" })).toBeTruthy();
  });

  it("진행자가 없으면 운영진에게 진행자 지정을 보여 준다", async () => {
    setClub("jokgu", "owner");
    mockGet.mockResolvedValue(detail({ facilitators: [] }));
    await renderScreen();
    expect(screen.getByText("진행자를 정하지 않았어요")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "진행자 지정" }));
    expect(mockPush).toHaveBeenCalledWith(`/event/${EVENT}/facilitators`);
  });

  it("다시 불러오면 진행자·조편성 버튼이 바뀐다 (포커스 복귀)", async () => {
    setClub("golf", "owner");
    mockCanMake.mockResolvedValue(true);
    mockGet.mockResolvedValue(
      detail({ facilitators: [], team_sheet_status: null }, { kind: "tournament" }),
    );
    await renderScreen();
    expect(screen.getByText("진행자를 정하지 않았어요")).toBeTruthy();
    expect(screen.getByRole("button", { name: "조편성 하기" })).toBeTruthy();

    mockGet.mockResolvedValue(
      detail(
        {
          facilitators: [{ user_id: "a0000000-0000-4000-8000-000000000002", name: "박총무" }],
          team_sheet_status: "final",
          my_rsvp: { status: "going", waitlist_pos: null },
          going_count: 13,
        },
        { kind: "tournament" },
      ),
    );
    mockCanMake.mockResolvedValue(false);
    // 참석 응답 후 reload와 같이, 포커스 복귀 시에도 같은 reload 경로를 탄다
    mockSubmitRsvp.mockResolvedValue({
      outcome: "sent",
      result: { status: "going", waitlist_pos: null },
    });
    await fireEvent.press(screen.getByRole("button", { name: "참석" }));
    expect(await screen.findByText("진행자 박총무")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "조편성 하기" })).toBeNull();
    expect(screen.getByRole("button", { name: "내 조 보기" })).toBeTruthy();
  });

  it("골프 일정은 장소 자막에 코스·티오프를 묶는다", async () => {
    setClub("golf");
    mockGet.mockResolvedValue(
      detail(
        {},
        {
          kind: "tournament",
          title: "토요일 정기 모임",
          course_name: "솔빛CC · OUT/IN",
          tee_time: "2026-12-12T22:30:00.000Z",
        },
      ),
    );
    await renderScreen();
    expect(screen.getByText(/코스 솔빛CC · OUT\/IN/)).toBeTruthy();
    expect(screen.getByText(/티오프 오전 7:30/)).toBeTruthy();
  });

  it("월례회는 도구 2×2와 운영 목록을 보여 준다 (운영진)", async () => {
    setClub("golf", "owner");
    mockGet.mockResolvedValue(detail({}, { kind: "tournament", title: "토요일 정기 모임" }));
    await renderScreen();
    expect(screen.getByRole("header", { name: "월례회" })).toBeTruthy();
    expect(screen.getByLabelText("월례회 도구")).toBeTruthy();
    for (const name of ["월례회 순위", "성적 일괄 입력", "일정 수정"]) {
      expect(screen.getByRole("button", { name })).toBeTruthy();
    }
    await fireEvent.press(screen.getByRole("button", { name: "월례회 순위" }));
    expect(mockPush).toHaveBeenCalledWith(`/tournament/${EVENT}`);
  });

  it("불러오지 못하면 상단 바와 오류 문장을 보여 준다", async () => {
    mockGet.mockRejectedValue(new Error("x"));
    await render(
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 390, height: 844 },
          insets: { top: 0, left: 0, right: 0, bottom: 0 },
        }}
      >
        <ThemeProvider>
          <EventDetailScreen />
        </ThemeProvider>
      </SafeAreaProvider>,
    );
    await screen.findByText("일정을 불러오지 못했어요");
    expect(screen.getByRole("button", { name: "뒤로" })).toBeTruthy();
  });

  it("이미 응답했으면 하단은 칩으로 접히고, 칩에서 다시 펼친다", async () => {
    mockGet.mockResolvedValue(detail({ my_rsvp: { status: "going", waitlist_pos: null } }));
    await renderScreen();
    const chip = await screen.findByRole("button", { name: /내 응답 참석/ });
    expect(screen.queryByRole("button", { name: "불참" })).toBeNull();
    await fireEvent.press(chip);
    expect(await screen.findByRole("button", { name: "참석", selected: true })).toBeTruthy();
    expect(screen.getByRole("button", { name: "응답 바 접기" })).toBeTruthy();
  });

  it("응답 바를 숨기면 본문 참석 여부에서 다시 고칠 수 있다", async () => {
    const { saveRsvpBarPrefs } = jest.requireMock("../rsvpBarPrefs") as {
      saveRsvpBarPrefs: jest.Mock;
    };
    await renderScreen();
    await fireEvent.press(await screen.findByRole("button", { name: "응답 바 숨기기" }));
    expect(saveRsvpBarPrefs).toHaveBeenCalledWith({ hidden: true });
    expect(screen.queryByRole("button", { name: "참석" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "응답 수정" }));
    expect(await screen.findByRole("button", { name: "참석" })).toBeTruthy();
    expect(saveRsvpBarPrefs).toHaveBeenCalledWith({ hidden: false });
  });
});

describe("일정 취소 (T-020d, FR-A32 ④)", () => {
  const SERIES = "a9999999-9999-4999-8999-999999999999";

  beforeAll(async () => {
    await setLocale("ko");
  });

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Date, "now").mockReturnValue(NOW);
    mockCanMake.mockResolvedValue(false);
    mockShareText.mockResolvedValue("copied");
    mockCanManage.mockResolvedValue(false);
    mockListItems.mockResolvedValue([]);
    mockListItemRsvps.mockResolvedValue([]);
    mockSetItemRsvp.mockResolvedValue(undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("취소된 일정: 줄 긋고 사유를 보이며 응답·수정·취소를 막는다", async () => {
    setClub("jokgu", "owner");
    mockGet.mockResolvedValue(
      detail(
        {},
        { cancelled_at: "2026-12-09T00:00:00Z", cancel_reason: "우천", series_id: SERIES },
      ),
    );
    await renderScreen();
    expect(screen.getByText("취소됨")).toBeTruthy();
    expect(screen.getByText("취소된 일정이에요 · 우천")).toBeTruthy();
    expect(screen.getByText("취소된 일정이라 응답할 수 없어요")).toBeTruthy();
    expect(screen.getByRole("button", { name: "참석" }).props.accessibilityState).toMatchObject({
      disabled: true,
    });
    expect(screen.queryByRole("button", { name: "일정 수정" })).toBeNull();
    expect(screen.queryByRole("button", { name: "일정 취소" })).toBeNull();
  });

  it("반복 일정: 이후 일정 모두 취소를 고르고 사유와 함께 보낸다", async () => {
    setClub("jokgu", "owner");
    mockGet.mockResolvedValue(detail({}, { series_id: SERIES }));
    mockListScope.mockResolvedValue([
      {
        id: EVENT,
        startsAt: "2026-12-12T06:00:00.000Z",
        seriesIndex: 3,
        overridden: false,
        responders: ["u1", "u2"],
      },
      {
        id: "e4",
        startsAt: "2026-12-19T06:00:00.000Z",
        seriesIndex: 4,
        overridden: true,
        responders: ["u3"],
      },
    ]);
    mockCancel.mockResolvedValue({ cancelled: 2, skipped_with_records: 0 });
    await renderScreen();
    await fireEvent.press(screen.getByRole("button", { name: "일정 취소" }));
    expect(screen.getByText("반복 일정을 취소해요")).toBeTruthy();
    expect(mockListScope).toHaveBeenCalledWith(SERIES, expect.any(Date));
    await waitFor(() =>
      expect(screen.getByText("참석 응답한 2명에게 취소 알림을 보내요.")).toBeTruthy(),
    );
    await fireEvent.press(
      screen.getByRole("radio", {
        name: "이후 일정 모두 취소, 12월 12일부터 2개를 취소하고 반복을 끝내요",
      }),
    );
    expect(screen.getByText("참석 응답한 3명에게 취소 알림을 보내요.")).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("취소 사유 (선택)"), "연말 휴식");
    await fireEvent.press(screen.getAllByRole("button", { name: "일정 취소" }).at(-1)!);
    expect(mockCancel).toHaveBeenCalledWith(EVENT, "following", "연말 휴식");
    expect(await screen.findByText("일정 2개를 취소했어요")).toBeTruthy();
  });

  it("반복이 아닌 일정은 범위 없이 취소한다", async () => {
    setClub("jokgu", "owner");
    mockGet.mockResolvedValue(detail());
    mockCancel.mockResolvedValue({ cancelled: 1, skipped_with_records: 0 });
    await renderScreen();
    await fireEvent.press(screen.getByRole("button", { name: "일정 취소" }));
    expect(screen.getByText("일정을 취소할까요?")).toBeTruthy();
    expect(screen.queryAllByRole("radio")).toHaveLength(0);
    expect(screen.getByText("참석 응답한 15명에게 취소 알림을 보내요.")).toBeTruthy();
    await fireEvent.press(screen.getAllByRole("button", { name: "일정 취소" }).at(-1)!);
    expect(mockCancel).toHaveBeenCalledWith(EVENT, "this", "");
    expect(mockListScope).not.toHaveBeenCalled();
  });

  it("회원에게는 일정 취소가 없다", async () => {
    setClub("jokgu", "member");
    mockGet.mockResolvedValue(detail());
    await renderScreen();
    expect(screen.queryByRole("button", { name: "일정 취소" })).toBeNull();
  });

  it("운영자는 참석 현황에서 세그먼트로 대신 응답하고 운영자 입력을 본다 (CLU-162)", async () => {
    const memberId = "b2222222-2222-4222-8222-222222222222";
    setClub("jokgu", "owner");
    mockCanManage.mockResolvedValue(true);
    mockListRoster.mockResolvedValue([
      {
        user_id: memberId,
        name: "김민수",
        is_placeholder: false,
        status: "maybe",
        waitlist_pos: null,
        set_by_admin: true,
      },
      {
        user_id: "e5555555-5555-4555-8555-555555555555",
        name: "명부회원",
        is_placeholder: true,
        status: null,
        waitlist_pos: null,
        set_by_admin: false,
      },
    ]);
    await renderScreen();
    expect(screen.getByRole("text", { name: "참석 12명 · 정원 16명" })).toBeTruthy();
    expect(screen.getByRole("header", { name: "회원별 참석 (전체 2명)" })).toBeTruthy();
    expect(screen.getByLabelText("회원별 참석 (전체 2명)")).toBeTruthy();
    expect(
      screen.getByText("참석 0 · 대기 0 · 미정 1 · 불참 0 · 미응답 1 · 클럽 활성 회원 2명"),
    ).toBeTruthy();
    expect(screen.queryByRole("header", { name: "참석 현황" })).toBeNull();
    expect(screen.getByText("운영자 입력")).toBeTruthy();
    expect(screen.getByLabelText("김민수 참석·불참·미정")).toBeTruthy();
    expect(screen.getByLabelText("명부회원, 앱 미가입 참석·불참·미정")).toBeTruthy();
    expect(screen.getByText("앱 미가입")).toBeTruthy();
    await fireEvent.press(
      within(screen.getByRole("tablist", { name: "김민수 참석·불참·미정" })).getByRole("tab", {
        name: "참석",
      }),
    );
    await waitFor(() => expect(mockSetMember).toHaveBeenCalledWith(EVENT, memberId, "going"));
  });

  it("일반 회원에게는 참석자 얼굴만 보이고 대리 응답 버튼이 없다 (CLU-210)", async () => {
    setClub("jokgu", "member");
    mockCanManage.mockResolvedValue(false);
    await renderScreen();
    expect(screen.getByLabelText("참석자")).toBeTruthy();
    expect(screen.queryByLabelText("참석 현황")).toBeNull();
    expect(screen.queryByRole("header", { name: /회원별 참석/ })).toBeNull();
    expect(screen.queryByRole("tablist", { name: /참석·불참·미정/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "미응답" })).toBeNull();
  });

  it("운영자가 미응답 회원을 식사에서 참석 처리하고 체크한다 (CLU-210)", async () => {
    const lunchId = "a1090000-0000-4000-8000-000000000001";
    const goingId = "b2222222-2222-4222-8222-222222222222";
    const noneId = "e5555555-5555-4555-8555-555555555555";
    setClub("jokgu", "owner");
    mockCanManage.mockResolvedValue(true);
    mockListRoster.mockResolvedValue([
      {
        user_id: goingId,
        name: "김민수",
        is_placeholder: false,
        status: "going",
        waitlist_pos: null,
        set_by_admin: false,
      },
      {
        user_id: noneId,
        name: "명부회원",
        is_placeholder: true,
        status: null,
        waitlist_pos: null,
        set_by_admin: false,
      },
    ]);
    mockListItems.mockResolvedValue([
      {
        id: lunchId,
        event_id: EVENT,
        kind: "lunch",
        title: "점심",
        sort_order: 1,
        attending_count: 1,
        guest_count: 0,
      },
    ]);
    mockListItemRsvps.mockResolvedValue([
      {
        user_id: goingId,
        name: "김민수",
        is_placeholder: false,
        attending: true,
        guest_count: 0,
        guest_names: [],
      },
    ]);
    await renderScreen();
    expect(await screen.findByRole("header", { name: "식사 참석" })).toBeTruthy();
    expect(screen.getByRole("switch", { name: "김민수 · 점심 참석" })).toBeTruthy();
    await fireEvent.press(
      screen.getByRole("button", { name: "명부회원, 앱 미가입 · 점심 참석 처리하고 체크" }),
    );
    await waitFor(() => expect(mockSetItemRsvp).toHaveBeenCalledWith(lunchId, noneId, true, 0, []));
  });
});
