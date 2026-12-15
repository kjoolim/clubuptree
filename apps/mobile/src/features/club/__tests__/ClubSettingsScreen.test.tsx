import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { setLocale } from "../../../lib/i18n";
import { ThemeProvider } from "../../../ui/theme";
import { useClubStore } from "../clubStore";
import { ClubSettingsScreen } from "../screens/ClubSettingsScreen";
import type { ClubSettingsOverview } from "../settingsApi";

const CLUB = "c1111111-1111-4111-8111-111111111111";
const mockOverview = jest.fn();
const mockUpdate = jest.fn();
const mockPush = jest.fn();
const mockBack = jest.fn();

jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  return {
    router: {
      push: (...args: unknown[]) => mockPush(...args),
      back: () => mockBack(),
      canGoBack: () => true,
      replace: jest.fn(),
    },
    useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]),
  };
});

jest.mock("../settingsApi", () => ({
  getClubSettingsOverview: (...args: unknown[]) => mockOverview(...args),
  updateClubSettings: (...args: unknown[]) => mockUpdate(...args),
}));

jest.mock("../membersApi", () => ({
  listClubMembers: () => Promise.resolve([]),
}));

jest.mock("../api", () => ({
  ...jest.requireActual("../api"),
  getGolfStartDefaults: () =>
    Promise.resolve({ teeIntervalMin: 7, splitMinGroups: 5, courseLabels: ["OUT", "IN"], genderMixDefault: "any" }),
}));

jest.mock("../../settlement/api", () => ({
  getClubSettlementSettings: () =>
    Promise.resolve({
      settlement_preset: "golf_monthly",
      settlement_preset_config: { prepaidAmount: 50000 },
      cancel_deadline_days: 3,
      late_cancel_policy: "full_charge",
      late_cancel_percent: null,
    }),
  updateClubSettlementSettings: jest.fn(),
}));

jest.mock("../../places/api", () => ({
  listPlaces: () =>
    Promise.resolve([
      {
        id: "p1",
        club_id: CLUB,
        name: "솔빛CC",
        map_url: null,
        note: null,
        course_labels: null,
        is_default: true,
        sort: 0,
        archived_at: null,
      },
    ]),
}));

jest.mock("../../events/api", () => ({
  listSeries: () => Promise.resolve([{ id: "s1" }]),
}));

jest.mock("../../awards/api", () => ({
  listAwardTypes: () =>
    Promise.resolve([
      { id: "a1", active: true },
      { id: "a2", active: true },
      { id: "a3", active: false },
    ]),
}));

const settings: ClubSettingsOverview["settings"] = {
  join_mode: "auto",
  invite_policy: "admins_only",
  require_real_name: false,
  require_bylaw_consent: false,
  visibility: "private",
  operation_mode: "roster",
  readonly_share: "cards",
  auto_confirm_hours: 48,
  team_making_policy: "admins_only",
  group_reveal_default: "on_finalize",
  group_makers: [],
  jokgu_players: 4,
  jokgu_sets_to_win: 2,
  jokgu_points_per_set: 15,
  jokgu_deuce_cap: null,
  member_scorecard_ocr_enabled: true,
};

function overview(sport: "golf" | "jokgu", patch: Partial<typeof settings> = {}) {
  return {
    settings: { ...settings, ...patch },
    club: { name: "위시티 굿샷", sport, region: "화성시" },
    termName: "2026",
    titleCount: 4,
  } satisfies ClubSettingsOverview;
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
        <ClubSettingsScreen />
      </ThemeProvider>
    </SafeAreaProvider>,
  );
}

describe("SCR-424 ClubSettingsScreen (T-007b)", () => {
  beforeAll(async () => {
    await setLocale("ko");
  });

  beforeEach(() => {
    jest.clearAllMocks();
    useClubStore.setState({
      activeClubId: CLUB,
      clubs: [{ id: CLUB, name: "위시티 굿샷", sport: "golf", role: "owner", level: 1 }],
    });
  });

  it("고정 헤더(뒤로)와 묶음별 줄에 지금 값을 요약해 보여준다", async () => {
    mockOverview.mockResolvedValue(overview("golf"));
    await renderScreen();

    expect(screen.getByRole("header", { name: "클럽 설정" })).toBeTruthy();
    for (const group of ["기본 정보", "운영", "가입·초대", "일정", "경기·시상"])
      expect(screen.getByRole("header", { name: group })).toBeTruthy();

    expect(await screen.findByRole("button", { name: "운영 방식, 명부 운영" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "회원 공개 범위, 카드만 공유" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "임기·직책, 2026 · 직책 4개" })).toBeEnabled();
    expect(await screen.findByRole("button", { name: "장소 관리, 기본 솔빛CC" })).toBeTruthy();
    expect(await screen.findByRole("button", { name: "반복 일정·연간 일정표, 1개" })).toBeTruthy();
    expect(await screen.findByRole("button", { name: "시상 항목, 2개" })).toBeTruthy();
    expect(
      await screen.findByRole("button", { name: "골프 티오프 기본값, 7분 간격 · OUT/IN" }),
    ).toBeTruthy();
    expect(screen.getByText("바꾼 설정은 바로 저장돼요. 지난 기록은 바뀌지 않아요.")).toBeTruthy();

    await fireEvent.press(screen.getByRole("button", { name: "뒤로" }));
    expect(mockBack).toHaveBeenCalled();
  });

  it.each([
    ["private", "비공개"],
    ["public", "공개"],
  ] as const)(
    "클럽 찾기 공개 %s는 생활어(%s)로 보이고 아직 준비 중이다",
    async (visibility, label) => {
      mockOverview.mockResolvedValue(overview("golf", { visibility }));
      await renderScreen();
      const row = await screen.findByRole("button", {
        name: `클럽 찾기에 공개, ${label}, 준비 중`,
      });
      expect(row).toBeDisabled();
      expect(screen.queryByText(visibility)).toBeNull();
    },
  );

  it("하위 화면이 있는 줄은 그 화면으로 간다 (임기·직책·핸디캡·시상·장소·반복 일정·클럽 정보·로컬 규칙)", async () => {
    mockOverview.mockResolvedValue(overview("golf"));
    await renderScreen();
    await fireEvent.press(await screen.findByRole("button", { name: /^임기·직책/ }));
    await fireEvent.press(await screen.findByRole("button", { name: "핸디캡 규칙" }));
    await fireEvent.press(await screen.findByRole("button", { name: /^시상 항목/ }));
    await fireEvent.press(await screen.findByRole("button", { name: /^장소 관리/ }));
    await fireEvent.press(await screen.findByRole("button", { name: /^반복 일정/ }));
    await fireEvent.press(screen.getByRole("button", { name: "이름·엠블럼·소개, 위시티 굿샷" }));
    await fireEvent.press(screen.getByRole("button", { name: "종목·지역, 골프 · 화성시" }));
    await fireEvent.press(await screen.findByRole("button", { name: "로컬 규칙" }));
    expect(mockPush.mock.calls.map((c) => c[0])).toEqual([
      "/club/terms",
      "/club/handicap-policy",
      "/club/awards",
      "/club/places",
      "/club/series",
      "/club/info",
      "/club/info",
      "/rules/local/edit",
    ]);
  });

  it("가입 시 회칙 동의와 개정 투표·동의 현황으로 간다 (T-065)", async () => {
    mockOverview.mockResolvedValue(overview("golf"));
    await renderScreen();
    expect(
      await screen.findByRole("button", { name: "가입 시 회칙 동의, 안 받아요" }),
    ).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "회칙 개정 투표" }));
    await fireEvent.press(screen.getByRole("button", { name: "회칙 동의 현황" }));
    expect(mockPush.mock.calls.map((c) => c[0])).toEqual(["/bylaws/vote/new", "/bylaws/consent"]);
  });

  it("가입 방식을 시트에서 고르면 바로 저장하고 줄 값이 바뀐다", async () => {
    mockOverview.mockResolvedValue(overview("golf"));
    mockUpdate.mockResolvedValue({ ...settings, join_mode: "approval" });
    await renderScreen();
    await fireEvent.press(await screen.findByRole("button", { name: "가입 방식, 바로 가입" }));
    await fireEvent.press(screen.getByRole("radio", { name: "운영진 승인" }));
    await waitFor(() => expect(mockUpdate).toHaveBeenCalledWith(CLUB, { join_mode: "approval" }));
    expect(await screen.findByRole("button", { name: "가입 방식, 운영진 승인" })).toBeTruthy();
  });

  it("족구 클럽은 세트 규칙·편 짤 수 있는 사람을 보여주고 골프 줄은 없다", async () => {
    useClubStore.setState({
      activeClubId: CLUB,
      clubs: [{ id: CLUB, name: "위시티 족구", sport: "jokgu", role: "owner", level: 1 }],
    });
    mockOverview.mockResolvedValue(overview("jokgu"));
    await renderScreen();
    expect(
      await screen.findByRole("button", { name: "세트 규칙, 15점 · 2세트 먼저, 준비 중" }),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "편 짤 수 있는 사람, 운영진만" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^조편성 권한/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /^조 공개 기본/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /^핸디캡 규칙/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /^골프 티오프/ })).toBeNull();
  });

  it("불러오지 못하면 알린다", async () => {
    mockOverview.mockRejectedValue(new Error("x"));
    await renderScreen();
    expect(await screen.findByText("설정을 불러오지 못했어요")).toBeTruthy();
  });
});
