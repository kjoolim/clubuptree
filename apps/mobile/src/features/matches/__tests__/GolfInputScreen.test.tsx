import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { setLocale } from "../../../lib/i18n";
import { ThemeProvider } from "../../../ui/theme";
import { useClubStore } from "../../club/clubStore";
import { LAKE_ID, SOL_ID, VALLEY_ID } from "../../golfVenues/__tests__/fixtures";
import { GolfInputScreen } from "../screens/GolfInputScreen";

const CLUB = "c1111111-1111-4111-8111-111111111111";
const ME = "a0000000-0000-4000-8000-000000000001";
const U2 = "a0000000-0000-4000-8000-000000000002";
const U3 = "a0000000-0000-4000-8000-000000000003";

const mockReplace = jest.fn();
const mockBack = jest.fn();
const mockSubmit = jest.fn();
const mockStore: Record<string, string> = {};

jest.mock("expo-router", () => ({
  router: {
    replace: (...args: unknown[]) => mockReplace(...args),
    back: (...args: unknown[]) => mockBack(...args),
    canGoBack: () => true,
  },
  useLocalSearchParams: () => ({}),
}));

jest.mock("../api", () => ({
  submitGolfRound: (...args: unknown[]) => mockSubmit(...args),
}));

jest.mock("../../golfVenues/api", () => ({
  searchGolfVenues: () => Promise.resolve([jest.requireActual("../../golfVenues/__tests__/fixtures").SOL]),
}));

jest.mock("../../club/membersApi", () => ({
  listClubMembers: () =>
    Promise.resolve([
      { user_id: ME, role: "owner", level: 5, is_facilitator: false, name: "김운영" },
      { user_id: U2, role: "member", level: 3, is_facilitator: false, name: "박정훈" },
      { user_id: U3, role: "member", level: 2, is_facilitator: false, name: "김도윤" },
    ]),
}));

jest.mock("../../../lib/platform/keyValueStore", () => ({
  keyValueStore: {
    getItem: (k: string) => Promise.resolve(mockStore[k] ?? null),
    setItem: (k: string, v: string) => {
      mockStore[k] = v;
      return Promise.resolve();
    },
  },
}));

jest.mock("../../../lib/auth/AuthContext", () => ({
  useAuth: () => ({ user: { id: "a0000000-0000-4000-8000-000000000001" } }),
}));

async function renderScreen() {
  useClubStore.setState({ activeClubId: CLUB });
  const view = await render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <ThemeProvider>
        <GolfInputScreen />
      </ThemeProvider>
    </SafeAreaProvider>,
  );
  await screen.findByRole("tab", { name: "스크린", selected: true });
  return view;
}

async function press(name: string | RegExp) {
  await fireEvent.press(screen.getByRole("button", { name }));
}

async function typeScore(digits: string) {
  for (const d of digits) await press(d);
}

describe("SCR-203 골프 라운드 입력 (목업 GolfInput)", () => {
  beforeAll(async () => {
    await setLocale("ko");
  });

  beforeEach(() => {
    mockSubmit.mockReset().mockResolvedValue("m1111111-1111-4111-8111-111111111111");
    mockReplace.mockReset();
    mockBack.mockReset();
    for (const k of Object.keys(mockStore)) delete mockStore[k];
  });

  it("목업 순서: 닫기·제목·규칙 → 스크린/필드 → 코스 → 18홀·기준타수 파 72 → 동반자 → 내 타수 → 패드 → 멀리건·저장", async () => {
    await renderScreen();
    expect(screen.getByText("골프 라운드 기록")).toBeTruthy();
    expect(screen.getByRole("button", { name: "닫기" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "골프 라운드 규칙" })).toBeTruthy();
    expect(screen.getByLabelText("코스")).toBeTruthy();
    expect(screen.getByRole("button", { name: "18홀", selected: true })).toBeTruthy();
    expect(screen.getByRole("button", { name: "기준타수 파 72, 바꾸기" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "동반자 추가" })).toBeTruthy();
    expect(screen.getByRole("summary", { name: "내 타수, 입력 전" })).toBeTruthy();
    for (const k of ["1", "5", "9", "0", "지움", "홀별"])
      expect(screen.getByRole("button", { name: k })).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: "멀리건 1회 사용", checked: false })).toBeTruthy();
    expect(screen.getByRole("button", { name: "저장하기" })).toBeTruthy();
  });

  it("패드로 88을 누르면 파 대비 +16, 지움으로 지운다", async () => {
    await renderScreen();
    await typeScore("88");
    expect(screen.getByRole("summary", { name: "내 타수, 88, +16" })).toBeTruthy();
    await press("지움");
    expect(screen.getByRole("summary", { name: "내 타수, 입력 전" })).toBeTruthy();
  });

  it("9홀로 바꾸면 기준타수가 파 36, 시트에서 1씩 바꾼다", async () => {
    await renderScreen();
    await press("9홀");
    expect(screen.getByRole("button", { name: "기준타수 파 36, 바꾸기" })).toBeTruthy();
    await press("기준타수 파 36, 바꾸기");
    await press("기준타수 1 늘리기");
    expect(screen.getByRole("button", { name: "기준타수 파 37, 바꾸기" })).toBeTruthy();
  });

  it("입력이 빠지면 저장 대신 이유를 보여 준다", async () => {
    await renderScreen();
    await press("저장하기");
    expect(screen.getByText("코스명을 입력해 주세요")).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("코스"), "골프존 식사점");
    await typeScore("12");
    await press("저장하기");
    expect(screen.getByText("모든 플레이어의 타수를 입력해 주세요")).toBeTruthy();
    expect(screen.getByText("타수는 18~200 사이여야 해요")).toBeTruthy();
    expect(mockSubmit).not.toHaveBeenCalled();
  });

  it("동반자 없이 저장하면 '저장했어요'만 보인다", async () => {
    await renderScreen();
    await fireEvent.changeText(screen.getByLabelText("코스"), "골프존 식사점");
    await typeScore("90");
    await press("저장하기");
    expect(await screen.findByText("저장했어요")).toBeTruthy();
    expect(screen.queryByText("확인 대기 중")).toBeNull();
    expect(screen.queryByText("동반자 없이 저장했어요")).toBeNull();
  });

  it("동반자를 시트에서 고르고, 누르면 그 사람 타수를 입력한 뒤 저장하고 확인 요청", async () => {
    await renderScreen();
    await fireEvent.changeText(screen.getByLabelText("코스"), "골프존 식사점");
    await press("동반자 추가");
    await press("박정훈");
    await press("김도윤");
    await fireEvent.press(screen.getAllByRole("button", { name: "닫기" }).at(-1)!);
    await typeScore("88");

    await press("박정훈 타수 입력");
    expect(screen.getByRole("summary", { name: "박정훈 타수, 입력 전" })).toBeTruthy();
    await typeScore("92");
    await press("김도윤 타수 입력");
    await typeScore("101");
    await press("김도윤 타수 입력");
    expect(screen.getByRole("summary", { name: "내 타수, 88, +16" })).toBeTruthy();

    await fireEvent.press(screen.getByRole("checkbox", { name: "멀리건 1회 사용" }));
    await press("저장하고 동반자에게 확인 요청");
    await waitFor(() => expect(mockSubmit).toHaveBeenCalled());
    expect(mockSubmit.mock.calls[0][0]).toMatchObject({
      club_id: CLUB,
      round_kind: "screen",
      course_name: "골프존 식사점",
      holes: 18,
      par: 72,
      scores: [
        { user_id: ME, gross: 88, mulligans_used: 1 },
        { user_id: U2, gross: 92 },
        { user_id: U3, gross: 101 },
      ],
      local_rules_applied: [{ rule_id: "mulligan", value: true }],
    });
    expect(await screen.findByText("동반자에게 확인 요청을 보냈어요")).toBeTruthy();
    expect(JSON.parse(mockStore[`golf:recent-courses:${CLUB}`] ?? "null")).toEqual(["골프존 식사점"]);
    expect(JSON.parse(mockStore[`golf:recent-companions:${CLUB}`] ?? "null")).toEqual([U2, U3]);
  });

  it("최근 코스 칩을 누르면 코스가 채워진다", async () => {
    mockStore[`golf:recent-courses:${CLUB}`] = JSON.stringify(["골프존 식사점", "카카오VX 일산"]);
    await renderScreen();
    await press("카카오VX 일산");
    expect(screen.getByLabelText("코스").props.value).toBe("카카오VX 일산");
  });

  it("홀별을 펼쳐 홀마다 더하면 합계가 타수가 된다", async () => {
    await renderScreen();
    await press("홀별");
    // 기본 타수=파 미상 시 4 → 18홀 72. 1홀 +2 · 2홀 +1 → 75 (+3)
    await press("1홀 1타 더하기");
    await press("1홀 1타 더하기");
    await press("2홀 1타 더하기");
    expect(screen.getByRole("summary", { name: "내 타수, 75, +3" })).toBeTruthy();
  });

  it("TC-GV-07 골프장 고르기에서 레이크/밸리를 고르면 코스·18홀·파 72가 채워지고 코스 연결과 함께 저장한다", async () => {
    await renderScreen();
    await press("골프장 고르기");
    await fireEvent.press(await screen.findByRole("button", { name: /^솔빛레이크CC, / }));
    // 27홀은 자동 선택 없음 → 전반·후반을 직접 고른다
    await press("전반 레이크");
    await press("후반 밸리");
    await press("솔빛레이크CC · 레이크/밸리 선택");
    expect(screen.getByLabelText("코스").props.value).toBe("솔빛레이크CC · 레이크/밸리");
    expect(screen.getByRole("tab", { name: "필드", selected: true })).toBeTruthy();
    expect(screen.getByRole("button", { name: "기준타수 파 72, 바꾸기" })).toBeTruthy();
    await typeScore("88");
    await press("저장하기");
    await waitFor(() => expect(mockSubmit).toHaveBeenCalled());
    expect(mockSubmit.mock.calls[0][0]).toMatchObject({
      round_kind: "field",
      course_name: "솔빛레이크CC · 레이크/밸리",
      holes: 18,
      par: 72,
      venue_id: SOL_ID,
      front_course_id: LAKE_ID,
      back_course_id: VALLEY_ID,
    });
  });

  it("코스를 고른 뒤 홀 수를 바꾸면 골프장만 남기고 코스 연결은 푼다", async () => {
    await renderScreen();
    await press("골프장 고르기");
    await fireEvent.press(await screen.findByRole("button", { name: /^솔빛레이크CC, / }));
    await press("전반 레이크");
    await press("후반 밸리");
    await press("솔빛레이크CC · 레이크/밸리 선택");
    await press("9홀");
    await typeScore("44");
    await press("저장하기");
    await waitFor(() => expect(mockSubmit).toHaveBeenCalled());
    const payload = mockSubmit.mock.calls[0][0];
    expect(payload).toMatchObject({ holes: 9, par: 36, venue_id: SOL_ID });
    expect(payload.front_course_id).toBeUndefined();
    expect(payload.back_course_id).toBeUndefined();
  });

  it("닫기는 뒤로 간다", async () => {
    await renderScreen();
    await press("닫기");
    expect(mockBack).toHaveBeenCalled();
  });
});
