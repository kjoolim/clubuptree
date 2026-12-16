import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { ThemeProvider } from "../../../ui/theme";
import { EventItemsScreen } from "../screens/EventItemsScreen";

const ITEM = "a1090000-0000-4000-8000-000000000001";
const EVENT = "a1090000-0000-4000-8000-000000000010";
const MEMBER = "a1090000-0000-4000-8000-000000000002";
const ROSTER = "a1090000-0000-4000-8000-000000000004";

const mockListItems = jest.fn();
const mockListRsvps = jest.fn();
const mockSetMember = jest.fn();
const mockListRoster = jest.fn();
const mockUpsert = jest.fn();
const mockDelete = jest.fn();
const mockSubmitMine = jest.fn();
let mockRole: "admin" | "member" = "admin";

jest.mock("expo-router", () => {
  const React = require("react");
  return {
    router: { back: jest.fn(), push: jest.fn() },
    useFocusEffect: (effect: () => void | (() => void)) => React.useEffect(effect, [effect]),
    useLocalSearchParams: () => ({ id: EVENT }),
  };
});

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, string | number>) => {
      if (key === "settlement.items.title") return "일정 구성";
      if (key === "settlement.items.toggleMine") return `${opts?.title} 참석`;
      if (key === "settlement.items.adminRoster") return `${opts?.title} 회원 대신 체크`;
      if (key === "settlement.items.toggleMember") return `${opts?.name} · ${opts?.title} 참석`;
      if (key === "settlement.items.showRoster") return "회원 대신 체크";
      if (key === "settlement.items.hideRoster") return "명단 접기";
      if (key === "settlement.items.headCount") {
        return `참석 ${opts?.members}명 · 게스트 ${opts?.guests}명`;
      }
      if (key === "roster.badgeNotJoined") return "앱 미가입";
      if (key === "events.detail.unanswered") return "미응답";
      if (key === "events.detail.markGoingAndCheck") return "참석 처리하고 체크";
      if (key === "events.detail.markGoingAndCheckA11y") {
        return `${opts?.name} · ${opts?.title} 참석 처리하고 체크`;
      }
      if (key === "settlement.items.guestLabel") return "게스트";
      if (key === "settlement.items.adminHint") return "힌트";
      if (key === "settlement.items.back") return "뒤로";
      if (key === "settlement.items.saved") return "저장했어요";
      if (key === "settlement.items.queued") return "연결되면 응답을 보낼게요";
      if (key === "settlement.items.addLunch") return "점심 추가";
      if (key === "settlement.items.addDinner") return "저녁 추가";
      if (key === "settlement.items.optedOut") return "빠짐";
      if (key === "settlement.items.editAction") return "수정";
      if (key === "settlement.items.deleteAction") return "삭제";
      if (key === "settlement.items.edit") return `${opts?.title} 수정`;
      if (key === "settlement.items.delete") return `${opts?.title} 삭제`;
      if (key === "settlement.share.action") return "식당 인원 공유";
      if (key === "settlement.share.itemAction") return "인원 공유";
      if (key === "settlement.share.itemActionA11y") return `${opts?.title} 인원 공유`;
      if (key === "settlement.share.title") return "식당 인원 공유";
      if (key === "settlement.share.close") return "닫기";
      if (key === "settlement.share.pickItems") return "공유할 항목을 골라 주세요";
      if (key === "settlement.share.pickItem") return `${opts?.title} 공유에 넣기`;
      if (key === "settlement.share.subtitle") return "식사 인원 요약";
      if (key === "settlement.share.section") return "항목별 인원";
      if (key === "settlement.share.members") return `회원 ${opts?.count}명`;
      if (key === "settlement.share.guests") return `게스트 ${opts?.count}명`;
      if (key === "settlement.share.totalHeads") return `합 ${opts?.count}명`;
      if (key === "settlement.share.headsInline")
        return `회원 ${opts?.members}명 + 게스트 ${opts?.guests}명 = ${opts?.total}명`;
      if (key === "settlement.share.footer") return "클럽업트리";
      if (key === "settlement.share.fileName") return "meal-heads.png";
      if (key === "settlement.share.clubFallback") return "우리 클럽";
      if (key === "settlement.share.eventFallback") return "월례회 식사";
      if (key === "settlement.kind.dinner") return "저녁";
      if (key === "settlement.kind.lunch") return "점심";
      if (key === "share.text") return "글로 공유";
      return key;
    },
    i18n: { language: "ko" },
  }),
}));

jest.mock("../../../lib/auth/AuthContext", () => ({
  useAuth: () => ({ user: { id: MEMBER } }),
}));

jest.mock("../../club/clubStore", () => ({
  useClubStore: (sel: (s: { clubs: unknown[]; activeClubId: string }) => unknown) =>
    sel({
      activeClubId: "c1090000-0000-4000-8000-000000000001",
      clubs: [
        {
          id: "c1090000-0000-4000-8000-000000000001",
          role: mockRole,
        },
      ],
    }),
}));

jest.mock("../../../lib/platform", () => ({
  useOnline: () => ({ isOnline: true, isOffline: false }),
}));

jest.mock("../../../lib/platform/shareImage", () => ({
  canRenderCardImage: false,
  shareText: jest.fn(async () => "copied"),
  shareCardImage: jest.fn(async () => "shared"),
  saveCardImage: jest.fn(async () => "downloaded"),
}));

jest.mock("../../sync/appOutbox", () => ({
  useAppOutbox: () => ({
    enqueue: jest.fn(),
    outbox: { remove: jest.fn() },
    flush: jest.fn(),
  }),
}));

jest.mock("../submitItemRsvp", () => ({
  submitItemRsvpViaOutbox: (...a: unknown[]) => mockSubmitMine(...a),
}));

jest.mock("../../events/rsvpApi", () => ({
  listEventRsvpRoster: (...a: unknown[]) => mockListRoster(...a),
}));

jest.mock("../api", () => ({
  listEventItems: (...a: unknown[]) => mockListItems(...a),
  listEventItemRsvps: (...a: unknown[]) => mockListRsvps(...a),
  setMemberItemRsvp: (...a: unknown[]) => mockSetMember(...a),
  upsertEventItem: (...a: unknown[]) => mockUpsert(...a),
  deleteEventItem: (...a: unknown[]) => mockDelete(...a),
  getEventPrepaid: jest.fn(async () => null),
  upsertEventPrepaid: jest.fn(async () => undefined),
}));

jest.mock("../../../lib/datetime", () => ({
  ...jest.requireActual("../../../lib/datetime"),
  deviceTimeZone: () => "Asia/Seoul",
}));

async function renderScreen() {
  return render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <ThemeProvider>
        <EventItemsScreen />
      </ThemeProvider>
    </SafeAreaProvider>,
  );
}

describe("EventItemsScreen (CLU-186 PR2)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockRole = "admin";
    mockListItems.mockResolvedValue([
      {
        id: ITEM,
        event_id: EVENT,
        kind: "lunch",
        title: "점심",
        sort_order: 1,
        attending_count: 1,
        guest_count: 0,
        my_attending: true,
      },
    ]);
    mockListRsvps.mockResolvedValue([
      {
        user_id: MEMBER,
        name: "member",
        is_placeholder: false,
        attending: true,
        guest_count: 0,
        guest_names: [],
      },
      {
        user_id: ROSTER,
        name: "명부회원",
        is_placeholder: true,
        attending: false,
        guest_count: 0,
        guest_names: [],
      },
    ]);
    mockSubmitMine.mockResolvedValue({ outcome: "sent" });
    mockSetMember.mockResolvedValue(undefined);
    mockListRoster.mockResolvedValue([
      {
        user_id: MEMBER,
        name: "member",
        is_placeholder: false,
        status: "going",
        waitlist_pos: null,
        set_by_admin: false,
      },
      {
        user_id: ROSTER,
        name: "명부회원",
        is_placeholder: true,
        status: "going",
        waitlist_pos: null,
        set_by_admin: false,
      },
      {
        user_id: "a1090000-0000-4000-8000-000000000099",
        name: "미응답회원",
        is_placeholder: false,
        status: null,
        waitlist_pos: null,
        set_by_admin: false,
      },
    ]);
  });

  it("참석 토글과 회원 대신 체크를 보여 준다", async () => {
    const ui = await renderScreen();
    expect(await ui.findByText("일정 구성")).toBeTruthy();
    expect(await ui.findByRole("switch", { name: "점심 참석" })).toBeTruthy();

    fireEvent.press(ui.getByRole("button", { name: "점심 회원 대신 체크" }));
    const rosterToggle = await ui.findByRole("switch", {
      name: "명부회원, 앱 미가입 · 점심 참석",
    });
    fireEvent.press(rosterToggle);
    await waitFor(() => {
      expect(mockSetMember).toHaveBeenCalledWith(ITEM, ROSTER, true, 0, []);
    });
    const unansweredBtn = await ui.findByRole("button", {
      name: "미응답회원 · 점심 참석 처리하고 체크",
    });
    await waitFor(() => {
      expect(unansweredBtn.props.accessibilityState?.disabled).not.toBe(true);
    });
    fireEvent.press(unansweredBtn);
    await waitFor(() => {
      expect(mockSetMember).toHaveBeenCalledWith(
        ITEM,
        "a1090000-0000-4000-8000-000000000099",
        true,
        0,
        [],
      );
    });
  });

  it("일반 회원은 대리 체크·추가 버튼이 없다", async () => {
    mockRole = "member";
    const ui = await renderScreen();
    expect(await ui.findByText("일정 구성")).toBeTruthy();
    expect(ui.queryByRole("button", { name: "점심 회원 대신 체크" })).toBeNull();
    expect(ui.queryByRole("button", { name: "점심 추가" })).toBeNull();
    expect(ui.queryByRole("button", { name: "저녁 추가" })).toBeNull();
  });

  it("내 참석을 끄면 아웃박스로 보낸다", async () => {
    const ui = await renderScreen();
    const mine = await ui.findByRole("switch", { name: "점심 참석" });
    fireEvent.press(mine);
    await waitFor(() => {
      expect(mockSubmitMine).toHaveBeenCalledWith(
        expect.objectContaining({
          itemId: ITEM,
          attending: false,
        }),
      );
    });
  });

  it("항목 카드에서 인원 공유를 열면 그 항목만 공유한다", async () => {
    const dinnerId = "a1090000-0000-4000-8000-000000000099";
    mockListItems.mockResolvedValue([
      {
        id: ITEM,
        event_id: EVENT,
        kind: "lunch",
        title: "점심",
        sort_order: 1,
        attending_count: 1,
        guest_count: 0,
        my_attending: true,
      },
      {
        id: dinnerId,
        event_id: EVENT,
        kind: "dinner",
        title: "저녁",
        sort_order: 2,
        attending_count: 2,
        guest_count: 1,
        my_attending: true,
      },
    ]);
    mockListRsvps.mockResolvedValue([]);
    const ui = await renderScreen();
    fireEvent.press(await ui.findByRole("button", { name: "저녁 인원 공유" }));
    expect(await ui.findByRole("header", { name: "식당 인원 공유" })).toBeTruthy();
    expect(ui.queryByRole("button", { name: "점심 공유에 넣기" })).toBeNull();
    expect(ui.getByRole("button", { name: "글로 공유" })).toBeTruthy();
  });

  it("일정 단위 공유에서는 항목을 고른 뒤 공유한다", async () => {
    const dinnerId = "a1090000-0000-4000-8000-000000000099";
    mockListItems.mockResolvedValue([
      {
        id: ITEM,
        event_id: EVENT,
        kind: "lunch",
        title: "점심",
        sort_order: 1,
        attending_count: 1,
        guest_count: 0,
        my_attending: true,
      },
      {
        id: dinnerId,
        event_id: EVENT,
        kind: "dinner",
        title: "저녁",
        sort_order: 2,
        attending_count: 2,
        guest_count: 1,
        my_attending: true,
      },
    ]);
    mockListRsvps.mockResolvedValue([]);
    const ui = await renderScreen();
    const openShare = await ui.findAllByRole("button", { name: "식당 인원 공유" });
    fireEvent.press(openShare[0]!);
    expect(await ui.findByText("공유할 항목을 골라 주세요")).toBeTruthy();
    expect(ui.getByRole("button", { name: "점심 공유에 넣기" })).toBeTruthy();
    expect(ui.getByRole("button", { name: "저녁 공유에 넣기" })).toBeTruthy();
    fireEvent.press(ui.getByRole("button", { name: "점심 공유에 넣기" }));
    expect(ui.getByRole("button", { name: "글로 공유" })).toBeTruthy();
  });
});
