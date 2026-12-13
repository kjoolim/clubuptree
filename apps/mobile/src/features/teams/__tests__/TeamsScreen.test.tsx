import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { setLocale } from "../../../lib/i18n";
import { ThemeProvider } from "../../../ui/theme";
import { useClubStore } from "../../club/clubStore";
import { TeamsScreen } from "../screens/TeamsScreen";

const CLUB = "c2222222-2222-4222-8222-222222222222";
const SHEET = "f2222222-2222-4222-8222-222222222222";
const u = (n: number) => `a0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const NAMES = ["김운영", "박정훈", "이성민", "정태영", "한지호"];

const mockCanMake = jest.fn();
const mockSheet = jest.fn();
const mockBalance = jest.fn();
const mockSave = jest.fn();
const mockFinalize = jest.fn();
const mockShareText = jest.fn();
const mockSubscribe = jest.fn();
const mockNotify = jest.fn();
const mockClose = jest.fn();
const mockMembers = jest.fn();
const mockGetEventDetail = jest.fn();

jest.mock("expo-router", () => ({
  router: { back: jest.fn(), canGoBack: () => true, replace: jest.fn() },
  useLocalSearchParams: () => ({ id: "e2222222-2222-4222-8222-222222222222" }),
}));

jest.mock("../../events/rsvpApi", () => ({
  getEventDetail: (...args: unknown[]) => mockGetEventDetail(...args),
}));

function jokguDetail(goingNames: string[]) {
  return {
    event: {
      id: "e2222222-2222-4222-8222-222222222222",
      club_id: CLUB,
      title: "목요 정기전",
      starts_at: "2026-12-17T10:00:00.000Z",
      kind: "regular",
    },
    my_rsvp: { status: "going" },
    going: goingNames.map((name, i) => ({
      user_id: `a0000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`,
      name,
    })),
    going_count: goingNames.length,
    waitlist_count: 0,
  };
}

jest.mock("../api", () => ({
  canMakeTeams: (...args: unknown[]) => mockCanMake(...args),
  loadTeamSheet: (...args: unknown[]) => mockSheet(...args),
  listEventPlayers: async () => {
    const detail = await mockGetEventDetail();
    return (detail.going as { user_id: string; name: string }[]).map((g) => ({
      ...g,
      is_placeholder: false,
    }));
  },
  listTeamRatings: () =>
    Promise.resolve({
      "a0000000-0000-4000-8000-000000000001": { value: 1618, provisional: false },
      "a0000000-0000-4000-8000-000000000002": { value: 1642, provisional: false },
      "a0000000-0000-4000-8000-000000000003": { value: 1597, provisional: false },
      "a0000000-0000-4000-8000-000000000004": { value: 1508, provisional: false },
      "a0000000-0000-4000-8000-000000000005": { value: 1400, provisional: true },
    }),
  invokeTeamsBalance: (...args: unknown[]) => mockBalance(...args),
  saveTeamSheet: (...args: unknown[]) => mockSave(...args),
  finalizeTeamSheet: (...args: unknown[]) => mockFinalize(...args),
  subscribeTeamsChannel: (...args: unknown[]) => mockSubscribe(...args),
}));

jest.mock("../../matches/api", () => ({
  getJokguClubRules: () =>
    Promise.resolve({ rules: { pointsPerSet: 15, setsToWin: 2, deuceCap: 17 }, playersPerSide: 4 }),
}));

jest.mock("../../club/membersApi", () => ({
  listClubMembers: (...args: unknown[]) => mockMembers(...args),
}));

jest.mock("../../club/settingsApi", () => ({
  getClubSettingsOverview: () =>
    Promise.resolve({
      settings: { group_reveal_default: "on_finalize", group_makers: [] },
      club: { name: "위시티 족구", sport: "jokgu", region: "화성시" },
      termName: null,
      titleCount: 0,
    }),
}));

jest.mock("../../../lib/platform/shareImage", () => ({
  canRenderCardImage: false,
  shareCardImage: jest.fn(),
  saveCardImage: jest.fn(),
  shareText: (...args: unknown[]) => mockShareText(...args),
}));

jest.mock("../../../lib/auth/AuthContext", () => ({
  useAuth: () => ({ user: { id: "a0000000-0000-4000-8000-000000000001" } }),
}));

jest.mock("../../../lib/datetime", () => ({
  ...jest.requireActual("../../../lib/datetime"),
  deviceTimeZone: () => "Asia/Seoul",
}));

async function renderScreen() {
  return await render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <ThemeProvider>
        <TeamsScreen />
      </ThemeProvider>
    </SafeAreaProvider>,
  );
}

async function press(name: string | RegExp) {
  await fireEvent.press(screen.getByRole("button", { name }));
}

const sheet = (status: "editing" | "final", slots: [number, number][]) => ({
  id: SHEET,
  mode: "manual",
  team_count: 2,
  seed: null,
  version: 3,
  status,
  team_slots: slots.map(([n, team_no]) => ({ user_id: u(n), team_no, is_captain: false })),
});

describe("SCR-205 TeamsScreen (T-033a)", () => {
  beforeAll(async () => {
    await setLocale("ko");
  });

  beforeEach(() => {
    jest.clearAllMocks();
    useClubStore.setState({
      activeClubId: CLUB,
      clubs: [{ id: CLUB, name: "위시티 족구", sport: "jokgu", role: "owner", level: 1 }],
    });
    mockGetEventDetail.mockResolvedValue(jokguDetail(NAMES));
    mockCanMake.mockResolvedValue(true);
    mockMembers.mockResolvedValue(
      NAMES.map((name, i) => ({
        user_id: u(i + 1),
        role: "member",
        level: 1,
        is_facilitator: false,
        name,
      })),
    );
    mockSheet.mockResolvedValue(
      sheet("editing", [
        [1, 1],
        [3, 1],
        [2, 2],
        [4, 2],
      ]),
    );
    mockSubscribe.mockReturnValue({ notifySaved: mockNotify, close: mockClose });
    mockSave.mockResolvedValue({ sheet_id: SHEET, version: 4 });
    mockFinalize.mockResolvedValue(undefined);
    mockShareText.mockResolvedValue("copied");
  });

  it("참석 0명이면 균형 좋음을 숨긴다", async () => {
    mockGetEventDetail.mockResolvedValue(jokguDetail([]));
    mockSheet.mockResolvedValue(sheet("editing", []));
    await renderScreen();
    expect(await screen.findByText("목요 정기전 · 출석 0명")).toBeTruthy();
    expect(screen.queryByText(/균형 좋음/)).toBeNull();
  });

  it("목업 순서: 제목·일정·출석, 방식, 안내(4인제·2팀), 팀 카드(평균·인원), 안 정한 회원", async () => {
    await renderScreen();
    expect(await screen.findByText("목요 정기전 · 출석 5명")).toBeTruthy();
    expect(screen.getByRole("header", { name: "편짜기 · 1게임" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "수동" }).props.accessibilityState).toMatchObject({
      selected: true,
    });
    expect(
      screen.getByText("회원을 끌어 놓거나, 탭한 뒤 팀을 고르세요 · 4인제 · 2팀"),
    ).toBeTruthy();
    expect(screen.getByRole("header", { name: "● 1팀" })).toBeTruthy();
    expect(screen.getByRole("header", { name: "▲ 2팀" })).toBeTruthy();
    // 1팀 (1618+1597)/2 = 1607.5 → 1,608
    expect(screen.getByText("1,608")).toBeTruthy();
    expect(screen.getByRole("button", { name: "이성민, 실력 점수 1,597" })).toBeTruthy();
    expect(screen.getByText("아직 안 정한 회원 1명")).toBeTruthy();
    expect(screen.getByRole("button", { name: "한지호, 실력 점수 배치 중" })).toBeTruthy();
    expect(screen.getByText("아직 안 정한 회원이 1명 있어요")).toBeTruthy();
    expect(screen.getByRole("button", { name: "편성 확정하고 공유" })).toBeDisabled();
  });

  it("회원을 탭한 뒤 팀을 고르면 옮기고, 팀 안 회원은 빼낼 수 있다", async () => {
    await renderScreen();
    await screen.findByText("아직 안 정한 회원 1명");
    await press("한지호, 실력 점수 배치 중");
    expect(
      screen.getByRole("button", { name: "한지호, 실력 점수 배치 중" }).props.accessibilityState,
    ).toMatchObject({ selected: true });
    await press("한지호 님을 2팀으로");
    expect(screen.getByText("아직 안 정한 회원 0명")).toBeTruthy();
    expect(screen.getByText(/팀 평균 차이 \d+점 · (균형 좋음|조금 기울었어요)/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "편성 확정하고 공유" })).toBeEnabled();

    await press("박정훈, 실력 점수 1,642");
    expect(screen.queryByRole("button", { name: "박정훈 님을 2팀으로" })).toBeNull();
    await press("박정훈 님을 1팀으로");
    await press("이성민, 실력 점수 1,597");
    await press("이성민 님을 안 정한 회원으로");
    expect(screen.getByText("아직 안 정한 회원 1명")).toBeTruthy();
  });

  it("확정하면 팀별로 저장하고, 다른 운영진에게 알린 뒤 글로 공유할 수 있다", async () => {
    await renderScreen();
    await screen.findByText("아직 안 정한 회원 1명");
    await press("한지호, 실력 점수 배치 중");
    await press("한지호 님을 2팀으로");
    await press("편성 확정하고 공유");
    await waitFor(() =>
      expect(mockFinalize).toHaveBeenCalledWith(SHEET, { mode: "on_finalize", at: undefined }),
    );
    expect(mockSave).toHaveBeenCalledWith(
      expect.objectContaining({
        sheet_id: SHEET,
        mode: "manual",
        team_count: 2,
        expected_version: 3,
        slots: expect.arrayContaining([
          { user_id: u(1), team_no: 1 },
          { user_id: u(5), team_no: 2 },
        ]),
      }),
    );
    expect(mockNotify).toHaveBeenCalled();
    expect(await screen.findByText("편성을 확정했어요")).toBeTruthy();
    expect(screen.getByRole("button", { name: "고친 내용으로 다시 확정" })).toBeTruthy();

    await press("글로 공유");
    await waitFor(() => expect(mockShareText).toHaveBeenCalled());
    const text = mockShareText.mock.calls[0][1] as string;
    expect(text).toContain("[위시티 족구] 목요 정기전 편성");
    expect(text).toContain("● 1팀 (평균 1,608)");
    expect(text).toContain("김운영, 이성민");
    expect(text).toContain("박정훈, 정태영, 한지호");
  });

  it("자동을 고르면 실력 점수로 다시 나누고, 다시 섞기를 할 수 있다", async () => {
    mockBalance.mockResolvedValue({
      seed: 9,
      teams: [
        { team_no: 1, player_ids: [u(1), u(4), u(5)], avg_rating: 1500 },
        { team_no: 2, player_ids: [u(2), u(3)], avg_rating: 1600 },
      ],
      spread: 100,
      repeat_pairs: 0,
      constraint_violations: 0,
    });
    await renderScreen();
    await screen.findByText("아직 안 정한 회원 1명");
    await fireEvent.press(screen.getByRole("tab", { name: "자동" }));
    await waitFor(() =>
      expect(mockBalance).toHaveBeenCalledWith(
        expect.objectContaining({ team_count: 2, player_ids: [u(1), u(2), u(3), u(4), u(5)] }),
      ),
    );
    expect(await screen.findByText("아직 안 정한 회원 0명")).toBeTruthy();
    expect(screen.getByRole("button", { name: "다시 섞기" })).toBeTruthy();
  });

  it("다른 운영진이 보고 있으면 이름을 보여 주고, 그쪽이 저장하면 다시 불러온다", async () => {
    await renderScreen();
    await screen.findByText("아직 안 정한 회원 1명");
    await waitFor(() => expect(mockSubscribe).toHaveBeenCalled());
    const [eventId, me, handlers] = mockSubscribe.mock.calls[0];
    expect(eventId).toBe("e2222222-2222-4222-8222-222222222222");
    expect(me).toBe(u(1));
    await act(async () => handlers.onViewers([u(2)]));
    expect(screen.getByText("박정훈 보는 중")).toBeTruthy();
    await act(async () => handlers.onViewers([u(2), u(3)]));
    expect(screen.getByText("박정훈 외 1명 보는 중")).toBeTruthy();

    mockSheet.mockResolvedValue(
      sheet("final", [
        [1, 1],
        [3, 1],
        [5, 1],
        [2, 2],
        [4, 2],
      ]),
    );
    await act(async () => handlers.onSaved());
    expect(await screen.findByText("다른 운영진이 편성을 저장해서 다시 불러왔어요")).toBeTruthy();
    expect(await screen.findByText("아직 안 정한 회원 0명")).toBeTruthy();
    expect(screen.getByText("편성을 확정했어요")).toBeTruthy();
  });

  it("화면을 떠나면 채널을 닫는다", async () => {
    const view = await renderScreen();
    await screen.findByText("아직 안 정한 회원 1명");
    await waitFor(() => expect(mockSubscribe).toHaveBeenCalled());
    await view.unmount();
    expect(mockClose).toHaveBeenCalled();
  });

  it("회원은 확정된 편성을 보고 공유만 할 수 있다 (끌기·탭 없음, 채널 안 들어감)", async () => {
    mockCanMake.mockResolvedValue(false);
    mockSheet.mockResolvedValue(
      sheet("final", [
        [1, 1],
        [3, 1],
        [5, 1],
        [2, 2],
        [4, 2],
      ]),
    );
    await renderScreen();
    expect(await screen.findByText("편성을 확정했어요")).toBeTruthy();
    expect(screen.getByRole("button", { name: "김운영, 실력 점수 1,618" })).toBeDisabled();
    expect(screen.queryByRole("tab", { name: "자동" })).toBeNull();
    expect(screen.queryByRole("button", { name: "편성 확정하고 공유" })).toBeNull();
    expect(screen.queryByText(/아직 안 정한 회원/)).toBeNull();
    expect(mockSubscribe).not.toHaveBeenCalled();
    expect(mockMembers).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "글로 공유" })).toBeTruthy();
  });

  it("회원은 편성 전이면 기다려 달라는 안내를 본다", async () => {
    mockCanMake.mockResolvedValue(false);
    mockSheet.mockResolvedValue(null);
    await renderScreen();
    expect(
      await screen.findByText("아직 편성 전이에요. 정해지면 여기서 볼 수 있어요"),
    ).toBeTruthy();
    expect(screen.queryByRole("header", { name: "● 1팀" })).toBeNull();
  });

  it("다른 사람이 먼저 저장했으면 알리고 다시 불러온다", async () => {
    const conflict = new Error("CONFLICT_VERSION");
    conflict.name = "CONFLICT_VERSION";
    mockSave.mockRejectedValue(conflict);
    await renderScreen();
    await screen.findByText("아직 안 정한 회원 1명");
    await press("한지호, 실력 점수 배치 중");
    await press("한지호 님을 1팀으로");
    await press("편성 확정하고 공유");
    expect(await screen.findByText("다른 사람이 먼저 수정했어요. 다시 불러왔어요")).toBeTruthy();
    expect(mockFinalize).not.toHaveBeenCalled();
    expect(mockSheet).toHaveBeenCalledTimes(2);
  });
});
