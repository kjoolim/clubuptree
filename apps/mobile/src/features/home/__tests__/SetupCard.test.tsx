import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import { setLocale } from "../../../lib/i18n";
import { ThemeProvider } from "../../../ui/theme";
import { SetupCard } from "../components/SetupCard";

const CLUB = "c1111111-1111-4111-8111-111111111111";
const USER = "u1111111-1111-4111-8111-111111111111";
const mockStatus = jest.fn();
const mockPush = jest.fn();
const mockStore: Record<string, string> = {};

jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  return {
    router: { push: (...args: unknown[]) => mockPush(...args) },
    useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]),
  };
});

jest.mock("../../../lib/platform/keyValueStore", () => ({
  keyValueStore: {
    getItem: (k: string) => Promise.resolve(mockStore[k] ?? null),
    setItem: (k: string, v: string) => {
      mockStore[k] = v;
      return Promise.resolve();
    },
  },
}));

jest.mock("../setupApi", () => ({
  ...jest.requireActual("../setupApi"),
  getClubSetupStatus: (...args: unknown[]) => mockStatus(...args),
}));

function status(
  steps: Partial<Record<"place" | "event" | "members", boolean>>,
  operationMode: "invite" | "roster" = "invite",
) {
  return {
    steps: { club: true, place: false, event: false, members: false, ...steps },
    memberCount: 1,
    operationMode,
  };
}

async function renderCard(userId = USER, sport: "golf" | "jokgu" | "badminton" = "golf") {
  return render(
    <ThemeProvider>
      <SetupCard clubId={CLUB} clubName="위시티 굿샷" userId={userId} sport={sport} />
    </ThemeProvider>,
  );
}

describe("SCR-101a 새 클럽 시작 카드 (T-007b ③)", () => {
  beforeAll(async () => {
    await setLocale("ko");
  });

  beforeEach(() => {
    jest.clearAllMocks();
    for (const k of Object.keys(mockStore)) delete mockStore[k];
  });

  it("서버 데이터로 끝난 단계를 표시하고 진행률을 보여준다", async () => {
    mockStatus.mockResolvedValue(status({}));
    await renderCard();
    expect(await screen.findByRole("header", { name: "클럽을 시작해 볼까요?" })).toBeTruthy();
    expect(mockStatus).toHaveBeenCalledWith(CLUB);
    expect(screen.getByText("4단계 중 1단계 끝 · 다 하면 사라져요")).toBeTruthy();
    expect(screen.getByLabelText("클럽 만들기, 끝났어요")).toBeTruthy();
    expect(screen.getByRole("progressbar", { name: "4단계 중 1단계 끝" })).toBeTruthy();
  });

  it("남은 단계를 누르면 해당 화면으로 간다", async () => {
    mockStatus.mockResolvedValue(status({ place: true }));
    await renderCard();
    await screen.findByText("4단계 중 2단계 끝 · 다 하면 사라져요");
    expect(screen.queryByRole("button", { name: "기본 장소 등록" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "첫 일정 만들기" }));
    await fireEvent.press(screen.getByRole("button", { name: "회원 초대 · 명부 등록" }));
    expect(mockPush.mock.calls.map((c) => c[0])).toEqual([
      "/event/new",
      `/club/invites?clubId=${CLUB}&clubName=${encodeURIComponent("위시티 굿샷")}&memberCount=1`,
    ]);
  });

  it("명부 운영이면 회원 단계가 명부 화면으로 간다", async () => {
    mockStatus.mockResolvedValue(status({ place: true, event: true }, "roster"));
    await renderCard();
    await fireEvent.press(await screen.findByRole("button", { name: "회원 초대 · 명부 등록" }));
    expect(mockPush).toHaveBeenCalledWith("/club/roster");
    expect(screen.getByText("명부에 회원을 올려 보세요")).toBeTruthy();
  });

  it("족구는 일정 부제에 월례회 문구를 쓰지 않는다", async () => {
    mockStatus.mockResolvedValue(status({ place: true }));
    await renderCard(USER, "jokgu");
    expect(await screen.findByText("정기 모임을 잡아 보세요")).toBeTruthy();
    expect(screen.queryByText("월례회는 1년치를 한 번에")).toBeNull();
  });

  it("골프는 월례회 1년치 부제를 쓴다", async () => {
    mockStatus.mockResolvedValue(status({ place: true }));
    await renderCard(USER, "golf");
    expect(await screen.findByText("월례회는 1년치를 한 번에")).toBeTruthy();
  });

  it("배드민턴은 일정 부제에 월례회 문구를 쓰지 않는다", async () => {
    mockStatus.mockResolvedValue(status({ place: true }));
    await renderCard(USER, "badminton");
    expect(await screen.findByText("정기 모임을 잡아 보세요")).toBeTruthy();
    expect(screen.queryByText("월례회는 1년치를 한 번에")).toBeNull();
  });

  it("네 단계를 다 하면 사라진다", async () => {
    mockStatus.mockResolvedValue(status({ place: true, event: true, members: true }));
    await renderCard();
    await waitFor(() => expect(mockStatus).toHaveBeenCalled());
    expect(screen.queryByText("클럽을 시작해 볼까요?")).toBeNull();
  });

  it("[닫기]는 클럽·사용자별로 저장해 다시 열어도 숨긴다", async () => {
    mockStatus.mockResolvedValue(status({}));
    const first = await renderCard();
    await fireEvent.press(await screen.findByRole("button", { name: "닫기" }));
    expect(screen.queryByText("클럽을 시작해 볼까요?")).toBeNull();
    await waitFor(() => expect(mockStore[`home:setup-dismissed:${CLUB}:${USER}`]).toBe("1"));
    await first.unmount();

    await renderCard();
    await waitFor(() => expect(mockStatus).toHaveBeenCalledTimes(2));
    expect(screen.queryByText("클럽을 시작해 볼까요?")).toBeNull();
  });

  it("다른 운영진에게는 [닫기]가 영향을 주지 않는다", async () => {
    mockStore[`home:setup-dismissed:${CLUB}:${USER}`] = "1";
    mockStatus.mockResolvedValue(status({}));
    await renderCard("u2222222-2222-4222-8222-222222222222");
    expect(await screen.findByText("클럽을 시작해 볼까요?")).toBeTruthy();
  });
});
