import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { setLocale } from "../../../lib/i18n";
import { ThemeProvider } from "../../../ui/theme";
import { useClubStore } from "../../club/clubStore";
import { AwardHistoryScreen } from "../screens/AwardHistoryScreen";

const CLUB = "c1111111-1111-4111-8111-111111111111";
const GRANT = "g1111111-1111-4111-8111-111111111111";

const mockHistory = jest.fn();
const mockRevoke = jest.fn();

jest.mock("../api", () => ({
  getAwardHistory: (...args: unknown[]) => mockHistory(...args),
  revokeAward: (...args: unknown[]) => mockRevoke(...args),
}));

jest.mock("react-native/Libraries/Share/Share", () => ({
  share: jest.fn(async () => ({ action: "sharedAction" })),
}));

const row = {
  id: GRANT,
  award_type_id: "a1111111-1111-4111-8111-111111111111",
  award_name: "메달리스트",
  event_id: "e1111111-1111-4111-8111-111111111111",
  user_id: "b1111111-1111-4111-8111-111111111111",
  user_name: "박정훈",
  granted_at: "2026-11-16T10:00:00Z",
  basis: {},
  next_eligible_at: "2027-05-16T10:00:00Z",
};

function asRole(role: "owner" | "member") {
  useClubStore.setState({
    activeClubId: CLUB,
    clubs: [{ id: CLUB, name: "위시티 자이 굿샷", sport: "golf", role, level: 1 }],
  });
}

async function renderScreen() {
  return await render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <ThemeProvider>
        <AwardHistoryScreen />
      </ThemeProvider>
    </SafeAreaProvider>,
  );
}

describe("AwardHistoryScreen (SCR-437 / T-048)", () => {
  beforeEach(async () => {
    await setLocale("ko");
    mockHistory.mockReset();
    mockRevoke.mockReset();
    mockHistory.mockResolvedValue([row]);
    mockRevoke.mockResolvedValue(undefined);
  });

  it("운영진은 행을 눌러 사유를 적고 시상을 취소한다", async () => {
    asRole("owner");
    await renderScreen();
    await fireEvent.press(
      await screen.findByRole("button", { name: "메달리스트 · 박정훈 시상 취소" }),
    );
    expect(await screen.findByText("시상을 취소할까요?")).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("취소 사유"), "잘못 확정했어요");
    await fireEvent.press(screen.getByRole("button", { name: "시상 취소" }));
    await waitFor(() =>
      expect(mockRevoke).toHaveBeenCalledWith(GRANT, "잘못 확정했어요"),
    );
    expect(await screen.findByText("시상을 취소했어요")).toBeTruthy();
  });

  it("회원은 취소 버튼을 보지 못한다", async () => {
    asRole("member");
    await renderScreen();
    await screen.findByText("메달리스트 · 박정훈");
    expect(screen.queryByRole("button", { name: "메달리스트 · 박정훈 시상 취소" })).toBeNull();
    expect(screen.queryByText("취소")).toBeNull();
  });
});
