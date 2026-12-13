import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { setLocale } from "../../../lib/i18n";
import { ThemeProvider } from "../../../ui/theme";
import { useClubStore } from "../../club/clubStore";
import { HomeEditScreen } from "../screens/HomeEditScreen";

const METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const CLUB = "c1111111-1111-4111-8111-111111111111";
const mockGetEditor = jest.fn();
const mockGetCover = jest.fn();
const mockSave = jest.fn();
const mockPublish = jest.fn();
const mockRevert = jest.fn();
const mockUpdateClub = jest.fn();

jest.mock("expo-router", () => ({
  router: { back: jest.fn(), push: jest.fn(), replace: jest.fn() },
}));

jest.mock("../api", () => ({
  getHomeLayoutEditor: (...a: unknown[]) => mockGetEditor(...a),
  getClubCoverInfo: (...a: unknown[]) => mockGetCover(...a),
  saveHomeLayoutDraft: (...a: unknown[]) => mockSave(...a),
  publishHomeLayout: (...a: unknown[]) => mockPublish(...a),
  revertHomeLayout: (...a: unknown[]) => mockRevert(...a),
}));

jest.mock("../../club/infoApi", () => {
  class MockUpdateClubFailed extends Error {
    kind: string;
    constructor(kind: string) {
      super(kind);
      this.kind = kind;
    }
  }
  return {
    updateClub: (...a: unknown[]) => mockUpdateClub(...a),
    UpdateClubFailed: MockUpdateClubFailed,
  };
});

async function renderEdit() {
  await render(
    <SafeAreaProvider initialMetrics={METRICS}>
      <ThemeProvider>
        <HomeEditScreen />
      </ThemeProvider>
    </SafeAreaProvider>,
  );
}

describe("SCR-106 클럽 홈 편집 (T-066)", () => {
  beforeAll(async () => {
    await setLocale("ko");
  });

  beforeEach(() => {
    mockGetEditor.mockReset();
    mockGetCover.mockReset();
    mockSave.mockReset();
    mockPublish.mockReset();
    mockRevert.mockReset();
    mockUpdateClub.mockReset();
    useClubStore.setState({
      activeClubId: CLUB,
      clubs: [{ id: CLUB, name: "위시티 족구", sport: "jokgu", role: "owner", level: 1 }],
    });
    mockGetCover.mockResolvedValue({
      name: "위시티 족구",
      theme_color: "#1f5c45",
      intro: "매주 토요일",
      founded_on: "2019-01-01",
      club_level: 7,
      memberCount: 48,
    });
    mockGetEditor.mockResolvedValue({
      blocks: [
        { key: "next_event", enabled: true, ord: 1, config: {} },
        { key: "pinned_notice", enabled: true, ord: 2, config: {} },
        { key: "ranking_top3", enabled: true, ord: 3, config: {} },
        { key: "activity_feed", enabled: true, ord: 4, config: {} },
        { key: "gallery", enabled: true, ord: 5, config: {} },
        { key: "rules_shortcut", enabled: true, ord: 6, config: {} },
        { key: "dues_status", enabled: true, ord: 7, config: {} },
        { key: "hall_of_fame", enabled: false, ord: 8, config: {} },
        { key: "custom_text", enabled: false, ord: 9, config: {} },
      ],
      draftId: null,
      template: "event_first",
      canRevert: false,
      customText: "",
    });
    mockSave.mockResolvedValue("d1111111-1111-4111-8111-111111111111");
    mockUpdateClub.mockResolvedValue({});
    mockPublish.mockResolvedValue(undefined);
  });

  it("블록 목록과 게시 버튼을 보여준다", async () => {
    await renderEdit();
    expect(await screen.findByRole("header", { name: "클럽 홈 편집" })).toBeTruthy();
    expect(screen.getByText("홈에 보일 블록")).toBeTruthy();
    expect(screen.getByRole("switch", { name: "다음 일정 표시" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "회원에게 게시" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "미리보기" })).toBeTruthy();
  });

  it("게시면 색·초안 저장 후 게시한다", async () => {
    await renderEdit();
    await screen.findByRole("button", { name: "회원에게 게시" });
    fireEvent.press(screen.getByRole("button", { name: "회원에게 게시" }));
    await waitFor(() => expect(mockPublish).toHaveBeenCalled());
    expect(mockUpdateClub).toHaveBeenCalled();
    expect(mockSave).toHaveBeenCalled();
  });

  it("회원이면 편집을 막는다", async () => {
    useClubStore.setState({
      activeClubId: CLUB,
      clubs: [{ id: CLUB, name: "위시티 족구", sport: "jokgu", role: "member", level: 1 }],
    });
    await renderEdit();
    expect(await screen.findByText("운영진만 홈을 편집할 수 있어요")).toBeTruthy();
  });
});
