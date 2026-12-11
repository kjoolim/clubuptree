import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { setLocale } from "../../../lib/i18n";
import { ThemeProvider } from "../../../ui/theme";
import { useClubStore } from "../../club/clubStore";
import { TournamentAwardsScreen } from "../screens/TournamentAwardsScreen";

const CLUB = "c1111111-1111-4111-8111-111111111111";
const EVENT = "e1111111-1111-4111-8111-111111111111";
const T1 = "a1111111-1111-4111-8111-111111111111";
const U1 = "b1111111-1111-4111-8111-111111111111";
const mockEventAwards = jest.fn();
const mockPreview = jest.fn();
const mockConfirm = jest.fn();
const mockShareText = jest.fn();

jest.mock("expo-router", () => ({
  router: { back: jest.fn(), canGoBack: () => true, replace: jest.fn() },
  useLocalSearchParams: () => ({ id: "e1111111-1111-4111-8111-111111111111" }),
}));

jest.mock("../../events/rsvpApi", () => ({
  getEventDetail: () =>
    Promise.resolve({
      event: {
        id: "e1111111-1111-4111-8111-111111111111",
        club_id: "c1111111-1111-4111-8111-111111111111",
        title: "11월 월례회",
        starts_at: "2026-11-15T23:00:00.000Z",
        kind: "tournament",
      },
      going: [{ user_id: "b1111111-1111-4111-8111-111111111111", name: "박정훈" }],
    }),
}));

jest.mock("../api", () => ({
  listEventAwards: (...args: unknown[]) => mockEventAwards(...args),
  listAwardTypes: () =>
    Promise.resolve([{ id: "a1111111-1111-4111-8111-111111111111", name: "메달리스트" }]),
  previewAwards: (...args: unknown[]) => mockPreview(...args),
  confirmAwards: (...args: unknown[]) => mockConfirm(...args),
}));

jest.mock("../../../lib/platform/shareImage", () => ({
  canRenderCardImage: true,
  shareCardImage: jest.fn(),
  saveCardImage: jest.fn(),
  shareText: (...args: unknown[]) => mockShareText(...args),
}));

jest.mock("../../../lib/datetime", () => ({
  ...jest.requireActual("../../../lib/datetime"),
  deviceTimeZone: () => "Asia/Seoul",
}));

const confirmed = [
  { award_type_id: T1, award_name: "메달리스트", user_id: U1, user_name: "박정훈", prize: "트로피" },
];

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
        <TournamentAwardsScreen />
      </ThemeProvider>
    </SafeAreaProvider>,
  );
}

describe("SCR-211 시상 (T-044a)", () => {
  beforeAll(async () => {
    await setLocale("ko");
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockShareText.mockResolvedValue("copied");
    mockPreview.mockResolvedValue([
      { award_type_id: T1, user_id: U1, basis: { metric: "gross" }, skipped: [], warnings: [] },
    ]);
  });

  it("회원은 확정된 시상을 보고 시상 카드를 공유한다", async () => {
    asRole("member");
    mockEventAwards.mockResolvedValue(confirmed);
    await renderScreen();
    expect(await screen.findByLabelText("메달리스트: 박정훈 (트로피)")).toBeTruthy();
    expect(screen.getByText("시상 결과")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "시상 확정" })).toBeNull();
    expect(mockPreview).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole("button", { name: "글로 공유" }));
    expect(mockShareText.mock.calls[0][1]).toBe(
      "[위시티 자이 굿샷] 11월 월례회 시상\n11월 16일 (월)\n\n메달리스트: 박정훈 (트로피)",
    );
  });

  it("확정 전이면 회원은 안내만 본다", async () => {
    asRole("member");
    mockEventAwards.mockResolvedValue([]);
    await renderScreen();
    expect(await screen.findByText(/아직 시상이 확정되지 않았어요/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "글로 공유" })).toBeNull();
  });

  it("운영진은 미리보기에서 확정하고, 확정되면 공유할 수 있다", async () => {
    asRole("owner");
    mockEventAwards.mockResolvedValueOnce([]).mockResolvedValue(confirmed);
    mockConfirm.mockResolvedValue(undefined);
    await renderScreen();
    expect(await screen.findByText("수상: 박정훈")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "시상 확정" }));
    await waitFor(() =>
      expect(mockConfirm).toHaveBeenCalledWith(
        EVENT,
        [{ award_type_id: T1, user_id: U1, basis: { metric: "gross" } }],
        [],
      ),
    );
    expect(await screen.findByText("시상이 확정됐어요")).toBeTruthy();
    expect(screen.getByLabelText("메달리스트: 박정훈 (트로피)")).toBeTruthy();
    expect(screen.getByRole("button", { name: "이미지 저장" })).toBeTruthy();
  });
});
