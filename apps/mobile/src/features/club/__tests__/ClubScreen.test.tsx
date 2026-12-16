import { fireEvent, render, screen } from "@testing-library/react-native";

import { setLocale } from "../../../lib/i18n";
import { ThemeProvider } from "../../../ui/theme";
import { useClubStore } from "../clubStore";
import { ClubScreen } from "../screens/ClubScreen";

const CLUB = "c1111111-1111-4111-8111-111111111111";
const ME = "u1111111-1111-4111-8111-111111111111";
const mockSummary = jest.fn();
const mockPush = jest.fn();

jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  return {
    router: { push: (...args: unknown[]) => mockPush(...args) },
    useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]),
  };
});

jest.mock("../../../lib/auth/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u1111111-1111-4111-8111-111111111111" } }),
}));

jest.mock("../menuApi", () => ({
  getClubMenuSummary: (...args: unknown[]) => mockSummary(...args),
}));

function setRole(role: "owner" | "admin" | "member") {
  useClubStore.setState({
    activeClubId: CLUB,
    clubs: [{ id: CLUB, name: "위시티 굿샷", sport: "golf", role, level: 1 }],
  });
}

async function renderScreen() {
  await render(
    <ThemeProvider>
      <ClubScreen />
    </ThemeProvider>,
  );
}

describe("SCR-401 ClubScreen (T-007b ①)", () => {
  beforeAll(async () => {
    await setLocale("ko");
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockSummary.mockResolvedValue({
      memberCount: 12,
      myName: "김민수",
      pendingCount: 2,
      canInvite: true,
    });
  });

  it("클럽 카드·모임 타일·운영·나 묶음을 목업 순서대로 보여준다", async () => {
    setRole("owner");
    await renderScreen();
    expect(screen.getByRole("header", { name: "위시티 굿샷" })).toBeTruthy();
    expect(await screen.findByText("골프 · 회원 12명 · 운영자")).toBeTruthy();
    expect(mockSummary).toHaveBeenCalledWith(CLUB, ME, true);

    const headers = screen.getAllByRole("header").map((h) => h.props.children);
    expect(headers).toEqual(["위시티 굿샷", "모임", "운영 · 운영진만 보여요", "나"]);

    for (const tile of ["일정", "공지", "회원", "앨범", "시상 기록", "내 회비", "규칙", "회칙"])
      expect(screen.getByRole("button", { name: tile })).toBeEnabled();

    expect(
      screen.getByRole("button", { name: "회원 관리 · 가입 승인, 승인 대기 2명" }),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "이 클럽에서 쓰는 이름, 김민수" })).toBeTruthy();
  });

  it("운영 묶음은 운영진에게만 보인다", async () => {
    setRole("member");
    mockSummary.mockResolvedValue({
      memberCount: 12,
      myName: "김민수",
      pendingCount: 0,
      canInvite: false,
    });
    await renderScreen();
    await screen.findByText("골프 · 회원 12명 · 회원");
    expect(mockSummary).toHaveBeenCalledWith(CLUB, ME, false);
    expect(screen.queryByRole("header", { name: "운영 · 운영진만 보여요" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^클럽 설정/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "회원 초대하기" })).toBeNull();
  });

  it("가입 대기가 없으면 배지 없이 이름만 읽는다", async () => {
    setRole("admin");
    mockSummary.mockResolvedValue({
      memberCount: 3,
      myName: null,
      pendingCount: 0,
      canInvite: true,
    });
    await renderScreen();
    expect(await screen.findByRole("button", { name: "회원 관리 · 가입 승인" })).toBeTruthy();
  });

  it("[초대]와 줄을 누르면 해당 화면으로 간다", async () => {
    setRole("owner");
    await renderScreen();
    await fireEvent.press(await screen.findByRole("button", { name: "회원 초대하기" }));
    await fireEvent.press(screen.getByRole("button", { name: "일정" }));
    await fireEvent.press(screen.getByRole("button", { name: "클럽 설정" }));
    await fireEvent.press(
      screen.getByRole("button", { name: "회원 관리 · 가입 승인, 승인 대기 2명" }),
    );
    await fireEvent.press(screen.getByRole("button", { name: "골프장·코스 관리" }));
    await fireEvent.press(screen.getByRole("button", { name: "다른 클럽으로 바꾸기 · 새 클럽" }));
    expect(mockPush.mock.calls.map((c) => c[0])).toEqual([
      `/club/invites?clubId=${CLUB}&clubName=${encodeURIComponent("위시티 굿샷")}&memberCount=12`,
      "/events",
      "/club/settings",
      "/club/members/manage",
      `/club/course-setup?clubId=${CLUB}`,
      "/club/switch",
    ]);
  });

  it("골프가 아니면 골프장·코스 관리 줄이 없다", async () => {
    useClubStore.setState({
      activeClubId: CLUB,
      clubs: [{ id: CLUB, name: "위시티 굿샷", sport: "jokgu", role: "owner", level: 1 }],
    });
    await renderScreen();
    await screen.findByRole("button", { name: "클럽 설정" });
    expect(screen.queryByRole("button", { name: "골프장·코스 관리" })).toBeNull();
  });

  it("불러오지 못하면 알린다", async () => {
    setRole("owner");
    mockSummary.mockRejectedValue(new Error("x"));
    await renderScreen();
    expect(
      await screen.findByText("클럽 정보를 불러오지 못했어요. 잠시 후 다시 열어 주세요"),
    ).toBeTruthy();
  });
});
