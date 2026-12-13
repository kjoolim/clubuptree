import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { setLocale } from "../../../lib/i18n";
import { ThemeProvider } from "../../../ui/theme";
import { useClubStore } from "../../club/clubStore";
import { LevelUpGate } from "../LevelUpGate";
import type { GrowthClub } from "../growthApi";

const mockGet = jest.fn();
const mockAck = jest.fn();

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
    ackLevelCelebration: (clubId: string) => mockAck(clubId),
  };
});

function club(
  partial: Partial<GrowthClub> & Pick<GrowthClub, "club_id" | "name" | "level">,
): GrowthClub {
  return {
    sport: "jokgu",
    xp: 200,
    celebrated_level: 1,
    pending: true,
    xp_floor: 80,
    xp_next: 250,
    badges: [],
    records: { attendance: 1, games: 2, wins: 1 },
    ...partial,
  };
}

const ACTIVE = "11111111-1111-4111-8111-111111111111";
const OTHER = "44444444-4444-4444-8444-444444444444";

async function renderGate() {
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
          <LevelUpGate />
        </ThemeProvider>
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
}

describe("LevelUpGate SCR-504", () => {
  beforeEach(async () => {
    await setLocale("ko");
    jest.clearAllMocks();
    useClubStore.setState({ activeClubId: ACTIVE, clubs: [] });
  });

  it("확인할 레벨이 없으면 모달이 없다", async () => {
    mockGet.mockResolvedValue([
      club({ club_id: ACTIVE, name: "위시티 족구", level: 2, celebrated_level: 2, pending: false }),
    ]);
    const { queryByRole } = await renderGate();
    await waitFor(() => expect(mockGet).toHaveBeenCalled());
    expect(queryByRole("button", { name: "확인" })).toBeNull();
  });

  it("활성 클럽 축하를 먼저 한 번 보여주고, 확인하면 다음 클럽으로 넘어간다", async () => {
    const rows = [
      club({ club_id: OTHER, name: "위시티 골프", level: 4, sport: "golf" }),
      club({
        club_id: ACTIVE,
        name: "위시티 족구",
        level: 5,
        celebrated_level: 2,
        xp: 700,
      }),
    ];
    mockGet.mockImplementation(async () => rows.filter((row) => row.pending));
    mockAck.mockImplementation(async (clubId: string) => {
      const row = rows.find((item) => item.club_id === clubId);
      if (row) {
        row.pending = false;
        row.celebrated_level = row.level;
      }
    });

    const { findByRole, findByText, queryByText } = await renderGate();
    expect(await findByText("위시티 족구에서 새 레벨을 달성했어요")).toBeTruthy();
    expect(await findByText("레벨 5")).toBeTruthy();
    expect(await findByText("레벨 2에서 한 번에 올랐어요")).toBeTruthy();

    await fireEvent.press(await findByRole("button", { name: "확인" }));
    await waitFor(() => expect(mockAck).toHaveBeenCalledWith(ACTIVE));
    expect(await findByText("위시티 골프에서 새 레벨을 달성했어요")).toBeTruthy();
    expect(queryByText("위시티 족구에서 새 레벨을 달성했어요")).toBeNull();

    await fireEvent.press(await findByRole("button", { name: "확인" }));
    await waitFor(() => expect(mockAck).toHaveBeenCalledWith(OTHER));
    await waitFor(() => expect(queryByText("레벨이 올랐어요")).toBeNull());
  });

  it("확인 저장이 실패하면 모달을 유지한다", async () => {
    mockGet.mockResolvedValue([club({ club_id: ACTIVE, name: "위시티 족구", level: 2 })]);
    mockAck.mockRejectedValue(new Error("fail"));
    const { findByRole, findByText } = await renderGate();
    await fireEvent.press(await findByRole("button", { name: "확인" }));
    expect(await findByText("확인을 저장하지 못했어요. 다시 눌러 주세요")).toBeTruthy();
    expect(await findByRole("button", { name: "확인" })).toBeTruthy();
  });
});
