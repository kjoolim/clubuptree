import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { setLocale } from "../../../lib/i18n";
import { ThemeProvider } from "../../../ui/theme";
import { useClubStore } from "../../club/clubStore";
import type { GrowthClub } from "../growthApi";
import { ProfileScreen } from "../screens/ProfileScreen";

const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockGet = jest.fn();
const mockSelect = jest.fn();

jest.mock("expo-router", () => ({
  useRouter: () => ({
    push: mockPush,
    replace: mockReplace,
    back: jest.fn(),
    canGoBack: () => true,
  }),
  Redirect: ({ href }: { href: string }) => {
    mockReplace(href);
    return null;
  },
}));

jest.mock("../../../lib/auth/AuthContext", () => ({
  useAuth: () => ({
    ready: true,
    session: { access_token: "x" },
    user: { id: "u1" },
    profile: { id: "u1", nickname: "김민준", locale: "ko" },
  }),
}));

jest.mock("../growthApi", () => {
  const actual = jest.requireActual("../growthApi");
  return {
    ...actual,
    getMyGrowth: () => mockGet(),
  };
});

jest.mock("../../club/selectActiveClub", () => ({
  selectActiveClub: (...args: unknown[]) => mockSelect(...args),
}));

const CLUBS: GrowthClub[] = [
  {
    club_id: "11111111-1111-4111-8111-111111111111",
    name: "위시티 족구",
    sport: "jokgu",
    level: 12,
    xp: 1240,
    celebrated_level: 12,
    pending: false,
    xp_floor: 1100,
    xp_next: 1400,
    badges: [
      {
        id: "22222222-2222-4222-8222-222222222222",
        code: "first_match",
        name_key: "badges.first_match.name",
        icon: "first_match",
        featured: true,
        earned_at: "2026-01-01T00:00:00Z",
      },
      {
        id: "33333333-3333-4333-8333-333333333333",
        code: "attend_10",
        name_key: "badges.attend_10.name",
        icon: "attend_10",
        featured: false,
        earned_at: "2026-02-01T00:00:00Z",
      },
    ],
    records: { attendance: 8, games: 14, wins: 9 },
  },
  {
    club_id: "44444444-4444-4444-8444-444444444444",
    name: "위시티 골프",
    sport: "golf",
    level: 4,
    xp: 400,
    celebrated_level: 4,
    pending: false,
    xp_floor: 300,
    xp_next: 500,
    badges: [],
    records: { attendance: 2, games: 3, wins: 0 },
  },
];

async function renderProfile() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  return render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <QueryClientProvider client={client}>
        <ThemeProvider>
          <ProfileScreen />
        </ThemeProvider>
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
}

describe("ProfileScreen SCR-502 /me/profile", () => {
  beforeEach(async () => {
    await setLocale("ko");
    jest.clearAllMocks();
    mockGet.mockResolvedValue(CLUBS);
    mockSelect.mockResolvedValue(undefined);
    useClubStore.setState({ activeClubId: CLUBS[0]!.club_id, clubs: [] });
  });

  it("레벨 링·XP·대표 배지·클럽별 기록을 보여 준다", async () => {
    const { getByRole, getByText, findByText, queryByText } = await renderProfile();

    expect(getByRole("header", { name: "내 프로필" })).toBeTruthy();
    expect(await findByText("레벨 12")).toBeTruthy();
    expect(getByText("1,240 XP")).toBeTruthy();
    expect(getByText("다음 레벨까지 160")).toBeTruthy();
    expect(getByText("첫 경기")).toBeTruthy();
    expect(queryByText("출석 10회")).toBeNull();
    expect(
      getByRole("button", { name: "위시티 족구, 레벨 12, 출석 8, 경기 14, 승리 9" }),
    ).toBeTruthy();
    expect(
      getByRole("button", { name: "위시티 골프, 레벨 4, 출석 2, 경기 3, 승리 0" }),
    ).toBeTruthy();
    expect(getByRole("button", { name: "배지 고르기" })).toBeTruthy();
  });

  it("다른 클럽을 누르면 그 클럽의 레벨과 빈 배지를 보여 준다", async () => {
    const { getByText, findByRole, findByText } = await renderProfile();
    await fireEvent.press(
      await findByRole("button", { name: "위시티 골프, 레벨 4, 출석 2, 경기 3, 승리 0" }),
    );
    expect(await findByText("레벨 4")).toBeTruthy();
    expect(getByText("아직 받은 배지가 없어요")).toBeTruthy();
  });

  it("배지 고르기는 그 클럽을 선택한 뒤 도감으로 간다", async () => {
    const { findByRole } = await renderProfile();
    await fireEvent.press(await findByRole("button", { name: "배지 고르기" }));
    await waitFor(() => expect(mockSelect).toHaveBeenCalledWith("u1", CLUBS[0]!.club_id));
    expect(mockPush).toHaveBeenCalledWith("/me/badges");
  });

  it("불러오기 실패에는 다시 시도만 있다", async () => {
    mockGet.mockRejectedValue(new Error("fail"));
    const { findByRole, queryByRole } = await renderProfile();
    expect(await findByRole("button", { name: "다시 시도" })).toBeTruthy();
    expect(queryByRole("button", { name: "배지 고르기" })).toBeNull();
  });

  it("클럽이 없으면 시작하기 하나만 있다", async () => {
    mockGet.mockResolvedValue([]);
    const { findByText, getByRole, queryByRole } = await renderProfile();
    expect(await findByText("가입한 클럽이 없어요")).toBeTruthy();
    expect(getByRole("button", { name: "클럽 시작하기" })).toBeTruthy();
    expect(queryByRole("button", { name: "배지 고르기" })).toBeNull();
  });
});
