import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import { setLocale } from "../../../lib/i18n";
import { ThemeProvider } from "../../../ui/theme";
import { NextEventCard } from "../components/NextEventCard";

const CLUB = "c1111111-1111-4111-8111-111111111111";
const EVENT = "e1111111-1111-4111-8111-111111111111";
const NOW = Date.parse("2026-12-11T00:00:00Z");

const mockNext = jest.fn();
const mockSubmitRsvp = jest.fn();
const mockPush = jest.fn();
const mockFlush = jest.fn().mockResolvedValue(undefined);
let mockOnline = true;

jest.mock("expo-router", () => ({
  router: { push: (...args: unknown[]) => mockPush(...args) },
}));

jest.mock("../api", () => ({
  getNextEvent: (...args: unknown[]) => mockNext(...args),
}));

jest.mock("../../events/submitRsvp", () => ({
  submitRsvpViaOutbox: (...args: unknown[]) => mockSubmitRsvp(...args),
}));

jest.mock("../../sync/appOutbox", () => ({
  useAppOutbox: () => ({
    enqueue: jest.fn(),
    outbox: { remove: jest.fn() },
    flush: (...args: unknown[]) => mockFlush(...args),
  }),
}));

jest.mock("../../../lib/platform", () => ({
  useOnline: () => ({ isOnline: mockOnline, isOffline: !mockOnline }),
}));

jest.mock("../../../lib/datetime", () => ({
  ...jest.requireActual("../../../lib/datetime"),
  deviceTimeZone: () => "Asia/Seoul",
}));

function next(over: Record<string, unknown> = {}, event: Record<string, unknown> = {}) {
  return {
    event: {
      id: EVENT,
      club_id: CLUB,
      title: "토요일 정기 모임",
      starts_at: "2026-12-12T06:00:00.000Z",
      ends_at: "2026-12-12T09:00:00.000Z",
      place_name: "족구장 A",
      capacity: 16,
      rsvp_deadline: "2026-12-12T03:00:00.000Z",
      kind: "regular",
      ...event,
    },
    my_rsvp: null,
    going: [],
    going_count: 12,
    waitlist_count: 0,
    maybe_count: 0,
    not_going_count: 0,
    facilitators: [],
    team_sheet_status: null,
    items: [],
    my_item_summary: null,
    my_settlement_summary: null,
    ...over,
  };
}

function cardUi(isAdmin = false) {
  return (
    <ThemeProvider>
      <NextEventCard clubId={CLUB} isAdmin={isAdmin} />
    </ThemeProvider>
  );
}

async function renderCard(isAdmin = false) {
  return render(cardUi(isAdmin));
}

describe("TC-APP-HOME-01 SCR-101 다음 일정 카드 (T-021b)", () => {
  beforeAll(async () => {
    await setLocale("ko");
  });

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Date, "now").mockReturnValue(NOW);
    mockOnline = true;
    mockNext.mockResolvedValue(next());
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("리프레시 Main 카드: NEXT ROUND · 마감 필 · 제목 · 참석 수 · 3버튼", async () => {
    await renderCard();
    expect(await screen.findByLabelText("다음 일정 · 마감까지 1일")).toBeTruthy();
    expect(screen.getByText("NEXT ROUND")).toBeTruthy();
    expect(screen.getByText("마감까지 1일")).toBeTruthy();
    expect(screen.getByRole("header", { name: "토요일 정기 모임" })).toBeTruthy();
    expect(screen.getByText("12월 12일 (토) 오후 3:00 · 족구장 A")).toBeTruthy();
    expect(screen.getByRole("progressbar", { name: "참석 12명, 정원 16명" })).toBeTruthy();
    expect(screen.getByText(/\/ 16명 참석/)).toBeTruthy();
    expect(screen.queryByText(/응답했어요/)).toBeNull();
    for (const name of ["참석", "불참", "미정"]) {
      expect(screen.getByRole("button", { name, selected: false })).toBeTruthy();
    }
    expect(mockNext).toHaveBeenCalledWith(CLUB, NOW);
  });

  it("홈에서 바로 참석 응답: 고른 버튼이 표시되고 참석 수가 오른다", async () => {
    mockSubmitRsvp.mockResolvedValue({
      outcome: "sent",
      result: { status: "going", waitlist_pos: null },
    });
    mockNext
      .mockResolvedValueOnce(next())
      .mockResolvedValueOnce(
        next({ my_rsvp: { status: "going", waitlist_pos: null }, going_count: 13 }),
      );
    await renderCard();
    await fireEvent.press(await screen.findByRole("button", { name: "참석" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "참석", selected: true })).toBeTruthy(),
    );
    expect(mockSubmitRsvp).toHaveBeenCalledWith(
      expect.objectContaining({ eventId: EVENT, status: "going", isOnline: true }),
    );
    expect(screen.getByRole("progressbar", { name: "참석 13명, 정원 16명" })).toBeTruthy();
    expect(screen.getByLabelText("참석으로 응답했어요 · +5 XP")).toBeTruthy();
  });

  it("이미 응답한 채 들어오면 칩만 보이고, 수정하면 버튼이 펼쳐진다 (CLU-172)", async () => {
    mockNext.mockResolvedValue(next({ my_rsvp: { status: "going", waitlist_pos: null } }));
    await renderCard();
    const chip = await screen.findByRole("button", { name: /내 응답 참석/ });
    expect(chip).toBeTruthy();
    expect(screen.queryByRole("button", { name: "미정" })).toBeNull();
    expect(screen.getByLabelText("참석으로 응답했어요 · +5 XP")).toBeTruthy();

    await fireEvent.press(chip);
    expect(await screen.findByRole("button", { name: "참석", selected: true })).toBeTruthy();
    expect(screen.getByRole("button", { name: "불참", selected: false })).toBeTruthy();
    expect(screen.getByRole("button", { name: "미정", selected: false })).toBeTruthy();
  });

  it("불참으로 응답한 상태면 칩 → 수정 후 불참이 고른 버튼", async () => {
    mockNext.mockResolvedValue(next({ my_rsvp: { status: "not_going", waitlist_pos: null } }));
    await renderCard();
    const chip = await screen.findByRole("button", { name: /내 응답 불참/ });
    expect(chip).toBeTruthy();
    expect(screen.getByLabelText("불참으로 응답했어요 · +5 XP")).toBeTruthy();
    await fireEvent.press(chip);
    expect(await screen.findByRole("button", { name: "불참", selected: true })).toBeTruthy();
    expect(screen.getByRole("button", { name: "참석", selected: false })).toBeTruthy();
  });

  it("서버가 거절하면 되돌리고 다시 눌러 달라고 알린다", async () => {
    mockSubmitRsvp.mockResolvedValue({ outcome: "rejected" });
    await renderCard();
    await fireEvent.press(await screen.findByRole("button", { name: "미정" }));
    expect(await screen.findByText("응답을 보내지 못했어요. 다시 눌러 주세요")).toBeTruthy();
    expect(screen.getByRole("button", { name: "미정", selected: false })).toBeTruthy();
  });

  it("오프라인이면 낙관을 유지하고 대기 안내를 보여 준다 (T-021c)", async () => {
    mockOnline = false;
    mockSubmitRsvp.mockResolvedValue({ outcome: "queued" });
    await renderCard();
    await fireEvent.press(await screen.findByRole("button", { name: "참석" }));
    expect(await screen.findByText("연결되면 응답을 보낼게요")).toBeTruthy();
    expect(screen.getByRole("button", { name: "참석", selected: true })).toBeTruthy();
    expect(screen.getByLabelText("참석으로 응답했어요 · +5 XP")).toBeTruthy();
  });

  it("연결되면 flush 후 응답 칩으로 접힌다 (T-021c · CLU-172)", async () => {
    mockOnline = false;
    mockSubmitRsvp.mockResolvedValue({ outcome: "queued" });
    mockNext
      .mockResolvedValueOnce(next())
      .mockResolvedValueOnce(next({ my_rsvp: { status: "not_going", waitlist_pos: null } }));
    const view = await renderCard();
    await fireEvent.press(await screen.findByRole("button", { name: "불참" }));
    expect(await screen.findByText("연결되면 응답을 보낼게요")).toBeTruthy();
    expect(screen.getByRole("button", { name: "불참", selected: true })).toBeTruthy();

    mockOnline = true;
    view.rerender(cardUi());
    await waitFor(() => expect(mockFlush).toHaveBeenCalled());
    // queued를 먼저 끄면 effect cleanup이 칩 접기를 막는다 → 칩·대기 안내가 같이 맞아야 한다
    expect(await screen.findByRole("button", { name: /내 응답 불참/ })).toBeTruthy();
    expect(screen.getByLabelText("불참으로 응답했어요 · +5 XP")).toBeTruthy();
    await waitFor(() => expect(screen.queryByText("연결되면 응답을 보낼게요")).toBeNull());
    expect(screen.queryByRole("button", { name: "미정" })).toBeNull();
  });

  it("취소된 일정이면 취소 문장을 보이고 응답 버튼을 끈다 (FR-A32 ④)", async () => {
    mockNext.mockResolvedValue(next({}, { cancelled_at: "2026-12-10T00:00:00Z" }));
    await renderCard();
    expect(await screen.findByText("취소된 일정이라 응답할 수 없어요")).toBeTruthy();
    expect(screen.getByRole("button", { name: "참석" }).props.accessibilityState).toMatchObject({
      disabled: true,
    });
  });

  it("정원이 차면 대기 순번을 보여 준다", async () => {
    mockNext.mockResolvedValue(next({ my_rsvp: { status: "waitlist", waitlist_pos: 2 } }));
    await renderCard();
    expect(await screen.findByText("정원이 차서 대기 2번째예요")).toBeTruthy();
    expect(screen.getByRole("button", { name: "참석", selected: true })).toBeTruthy();
  });

  it("마감이 지나면 버튼이 꺼지고 마감 문장", async () => {
    mockNext.mockResolvedValue(
      next({}, { rsvp_deadline: "2026-12-10T09:00:00.000Z", capacity: null }),
    );
    await renderCard();
    expect(await screen.findByLabelText("다음 일정 · 응답 마감")).toBeTruthy();
    expect(screen.getByText("응답 마감")).toBeTruthy();
    expect(screen.getByText("응답이 마감됐어요")).toBeTruthy();
    expect(screen.getByRole("button", { name: "참석", disabled: true })).toBeTruthy();
    expect(screen.queryByText(/\/ \d+명 참석/)).toBeNull();
  });

  it("제목을 누르면 일정 상세로 간다", async () => {
    await renderCard();
    await fireEvent.press(await screen.findByRole("link", { name: "토요일 정기 모임 일정 보기" }));
    expect(mockPush).toHaveBeenCalledWith(`/event/${EVENT}`);
  });

  it("QR로 출석을 누르면 /scan으로 간다 (T-022a)", async () => {
    await renderCard();
    await fireEvent.press(await screen.findByRole("button", { name: "QR로 출석" }));
    expect(mockPush).toHaveBeenCalledWith("/scan");
  });

  it("취소된 일정에는 QR로 출석이 없다", async () => {
    mockNext.mockResolvedValue(next({}, { cancelled_at: "2026-12-10T00:00:00Z" }));
    await renderCard();
    await screen.findByText("취소된 일정이라 응답할 수 없어요");
    expect(screen.queryByRole("button", { name: "QR로 출석" })).toBeNull();
  });

  it("일정이 없으면 운영진에게 [일정 만들기]", async () => {
    mockNext.mockResolvedValue(null);
    await renderCard(true);
    expect(await screen.findByText("예정된 일정이 없어요")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "일정 만들기" }));
    expect(mockPush).toHaveBeenCalledWith("/event/new");
  });

  it("일정이 없으면 회원에게는 문장만", async () => {
    mockNext.mockResolvedValue(null);
    await renderCard(false);
    expect(await screen.findByText("예정된 일정이 없어요")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "일정 만들기" })).toBeNull();
  });
});
