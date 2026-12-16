import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { setLocale } from "../../../lib/i18n";
import { ThemeProvider } from "../../../ui/theme";
import { useClubStore } from "../../club/clubStore";
import { CourseSetupScreen } from "../screens/CourseSetupScreen";

const CLUB = "c1111111-1111-4111-8111-111111111111";
const COURSE = "3e4fe0c3-9488-46dd-bed9-6d2ac6ffa3bb";
const VENUE = "v1111111-1111-4111-8111-111111111111";

const MATCH = "m1111111-1111-4111-8111-111111111111";
const OTHER = "6a6532e6-718c-4bf3-8eac-02916dfad799";

const mockMeta = jest.fn();
const mockDetail = jest.fn();
const mockUpsert = jest.fn();
const mockSearch = jest.fn();
const mockGolfRound = jest.fn();
let mockParams: { courseId?: string; matchId?: string; clubId?: string } = {
  courseId: COURSE,
  clubId: CLUB,
};

jest.mock("expo-router", () => ({
  router: { canGoBack: () => true, back: jest.fn(), push: jest.fn(), replace: jest.fn() },
  useLocalSearchParams: () => mockParams,
}));

jest.mock("../api", () => ({
  getGolfCourseMeta: (...a: unknown[]) => mockMeta(...a),
  getCourseHolesDetail: (...a: unknown[]) => mockDetail(...a),
  upsertClubCourseOverride: (...a: unknown[]) => mockUpsert(...a),
  searchGolfVenues: (...a: unknown[]) => mockSearch(...a),
}));

jest.mock("../../matches/api", () => ({
  getGolfRound: (...a: unknown[]) => mockGolfRound(...a),
}));

jest.mock("../components/GolfVenueSheet", () => ({
  GolfVenueSheet: () => null,
}));

async function renderScreen(role: "owner" | "member" = "owner") {
  useClubStore.setState({
    activeClubId: CLUB,
    clubs: [{ id: CLUB, name: "굿샷", sport: "golf", role, level: 1 }],
  });
  return render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <ThemeProvider>
        <CourseSetupScreen />
      </ThemeProvider>
    </SafeAreaProvider>,
  );
}

describe("CLU-203 CourseSetupScreen", () => {
  beforeAll(async () => {
    await setLocale("ko");
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockParams = { courseId: COURSE, clubId: CLUB };
    mockGolfRound.mockResolvedValue(null);
    mockMeta.mockResolvedValue({
      id: COURSE,
      name: "레이크",
      holes: 9,
      par: 36,
      holePars: null,
      venueId: VENUE,
      venueName: "솔빛레이크CC",
      venueKind: "field",
    });
    mockDetail.mockResolvedValue({
      course_id: COURSE,
      holes: 9,
      par: 36,
      hole_pars: null,
      hole_handicaps: null,
      source: "master_unverified",
      verified: false,
    });
    mockUpsert.mockResolvedValue("o1111111-1111-4111-8111-111111111111");
    mockSearch.mockResolvedValue([]);
  });

  it("운영진이 아니면 안내만 보인다", async () => {
    await renderScreen("member");
    expect(await screen.findByText("코스 홀 정보는 운영진만 넣을 수 있어요")).toBeTruthy();
  });

  it("홀 파 칩과 출처 배지를 보이고 저장한다", async () => {
    await renderScreen("owner");
    expect(await screen.findByRole("header", { name: "솔빛레이크CC" })).toBeTruthy();
    expect(screen.getByText("확인 전")).toBeTruthy();
    expect(screen.getByRole("button", { name: "1홀 파 3" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "1홀 파 6" })).toBeTruthy();

    await fireEvent.press(screen.getByRole("button", { name: "1홀 파 3" }));
    await fireEvent.press(screen.getByRole("button", { name: "저장" }));

    await waitFor(() => {
      expect(mockUpsert).toHaveBeenCalledWith(
        expect.objectContaining({
          clubId: CLUB,
          courseId: COURSE,
          holePars: [3, 4, 4, 4, 4, 4, 4, 4, 4],
          par: 35,
        }),
      );
    });
    expect(await screen.findByText("저장했어요")).toBeTruthy();
  });

  it("경기에 코스가 없으면 저장해도 아직 안 보인다고 안내한다", async () => {
    mockParams = { courseId: COURSE, matchId: MATCH, clubId: CLUB };
    mockGolfRound.mockResolvedValue({
      round_kind: "field",
      course_name: "이름만",
      holes: 9,
      par: 36,
      front_course_id: null,
      back_course_id: null,
    });
    await renderScreen("owner");
    expect(
      await screen.findByText(
        "이 경기에 코스가 없어요. 저장해도 경기에는 아직 안 보여요. 경기 상세에서 코스를 먼저 골라 주세요",
      ),
    ).toBeTruthy();
    expect(mockGolfRound).toHaveBeenCalledWith(MATCH);
  });

  it("저장한 코스가 경기 코스와 다르면 안내한다", async () => {
    mockParams = { courseId: COURSE, matchId: MATCH, clubId: CLUB };
    mockGolfRound.mockResolvedValue({
      round_kind: "field",
      course_name: "다른 코스",
      holes: 9,
      par: 36,
      front_course_id: OTHER,
      back_course_id: null,
    });
    await renderScreen("owner");
    expect(
      await screen.findByText(
        "저장한 코스가 이 경기의 코스와 달라요. 경기 상세에서 같은 코스를 골라야 반영돼요",
      ),
    ).toBeTruthy();
  });

  it("경기 코스와 같으면 저장 후 경기로 돌아가면 반영된다고 안내한다", async () => {
    mockParams = { courseId: COURSE, matchId: MATCH, clubId: CLUB };
    mockGolfRound.mockResolvedValue({
      round_kind: "field",
      course_name: "솔빛 · 레이크",
      holes: 9,
      par: 36,
      front_course_id: COURSE,
      back_course_id: null,
    });
    mockDetail
      .mockResolvedValueOnce({
        course_id: COURSE,
        holes: 9,
        par: 36,
        hole_pars: null,
        hole_handicaps: null,
        source: "master_unverified",
        verified: false,
      })
      .mockResolvedValue({
        course_id: COURSE,
        holes: 9,
        par: 35,
        hole_pars: [3, 4, 4, 4, 4, 4, 4, 4, 4],
        hole_handicaps: null,
        source: "club_override",
        verified: false,
      });
    await renderScreen("owner");
    expect(await screen.findByRole("header", { name: "솔빛레이크CC" })).toBeTruthy();
    expect(
      screen.queryByText(
        "저장한 코스가 이 경기의 코스와 달라요. 경기 상세에서 같은 코스를 골라야 반영돼요",
      ),
    ).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "1홀 파 3" }));
    await fireEvent.press(screen.getByRole("button", { name: "저장" }));
    expect(await screen.findByText("저장했어요. 경기로 돌아가면 홀 파가 바로 보여요")).toBeTruthy();
    expect(screen.getByText("우리 클럽 수정")).toBeTruthy();
  });
});
