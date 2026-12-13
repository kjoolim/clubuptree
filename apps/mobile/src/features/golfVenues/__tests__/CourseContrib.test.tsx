import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { setLocale } from "../../../lib/i18n";
import { ThemeProvider } from "../../../ui/theme";
import { useClubStore } from "../../club/clubStore";
import { GolfContribFailed } from "../api";
import { GolfVenueSheet } from "../components/GolfVenueSheet";
import { NURI, SOL, SOL_ID, VALLEY_ID } from "./fixtures";

const CLUB = "c1111111-1111-4111-8111-111111111111";
const NEW_ID = "90000000-0000-4000-8000-0000000000aa";
const mockSearch = jest.fn();
const mockAddCourses = jest.fn();
const mockAddVenue = jest.fn();
const mockSuggest = jest.fn();

jest.mock("../api", () => ({
  ...jest.requireActual("../api"),
  searchGolfVenues: (...args: unknown[]) => mockSearch(...args),
  addGolfCourses: (...args: unknown[]) => mockAddCourses(...args),
  addGolfVenue: (...args: unknown[]) => mockAddVenue(...args),
  suggestGolfCourseChange: (...args: unknown[]) => mockSuggest(...args),
  listMyGolfSuggestions: () => Promise.resolve([]),
}));

function asRole(role: "admin" | "member") {
  useClubStore.setState({
    activeClubId: CLUB,
    clubs: [{ id: CLUB, name: "굿샷", sport: "golf", role, level: 1 }],
  });
}

async function renderSheet() {
  const onPick = jest.fn();
  await render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <ThemeProvider>
        <GolfVenueSheet visible clubId={CLUB} onPick={onPick} onClose={jest.fn()} />
      </ThemeProvider>
    </SafeAreaProvider>,
  );
  return { onPick };
}

async function press(name: string | RegExp) {
  await fireEvent.press(screen.getByRole("button", { name }));
}

async function openNuriRegister() {
  await fireEvent.press(await screen.findByRole("button", { name: /^누리레이크GC, / }));
  await press("코스 정보 등록");
}

describe("SCR-438b 코스 정보 등록·수정 제안 (목업 CourseEdit, FR-B29)", () => {
  beforeAll(async () => {
    await setLocale("ko");
  });
  beforeEach(() => {
    mockSearch.mockReset().mockResolvedValue([SOL, NURI]);
    mockAddCourses.mockReset();
    mockAddVenue.mockReset();
    mockSuggest.mockReset();
    asRole("admin");
  });

  it("목업 순서: 뒤로·제목 → 골프장 카드 → 안내 → 코스 이름/홀/파 줄 → 코스 추가 → 합계 → 등록하고 고르기", async () => {
    await renderSheet();
    await openNuriRegister();
    expect(screen.getByText("코스 정보 등록")).toBeTruthy();
    expect(screen.getByRole("button", { name: "뒤로" })).toBeTruthy();
    expect(
      screen.getByLabelText("누리레이크GC, 강원 원주 · 27홀 · 회원제, (공공데이터)"),
    ).toBeTruthy();
    expect(screen.getByText(/이 골프장의 코스를 처음 등록해요\./)).toBeTruthy();
    expect(screen.getByText("등록하면 다른 클럽도 함께 써요.")).toBeTruthy();
    for (const n of [1, 2, 3]) {
      expect(screen.getByLabelText(`코스 ${n} 이름`)).toBeTruthy();
      expect(screen.getByLabelText(`코스 ${n} 홀 수`).props.value).toBe("9");
      expect(screen.getByLabelText(`코스 ${n} 파`).props.value).toBe("36");
      expect(screen.getByRole("button", { name: `코스 ${n} 지우기` })).toBeTruthy();
    }
    expect(screen.getByRole("button", { name: "+ 코스 추가" })).toBeTruthy();
    expect(screen.getByText("합계 27홀")).toBeTruthy();
    expect(screen.getByText(/공공데이터 홀 수와 같아요 ✓/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "등록하고 고르기" })).toBeTruthy();
  });

  it("TC-GV-03 코스 세 개를 등록하면 선택 화면으로 돌아와 전반·후반을 고른다", async () => {
    mockAddCourses.mockImplementation((_id: string, cs: { name: string }[]) =>
      Promise.resolve(
        cs.map((c, i) => ({
          ...c,
          id: `9300000${i}-0000-4000-8000-000000000000`,
          verified: false,
        })),
      ),
    );
    const { onPick } = await renderSheet();
    await openNuriRegister();
    await fireEvent.changeText(screen.getByLabelText("코스 1 이름"), "레이크");
    await fireEvent.changeText(screen.getByLabelText("코스 2 이름"), "힐");
    await fireEvent.changeText(screen.getByLabelText("코스 3 이름"), "포레스트");
    await press("등록하고 고르기");
    expect(mockAddCourses).toHaveBeenCalledWith(NURI.id, [
      { name: "레이크", holes: 9, par: 36 },
      { name: "힐", holes: 9, par: 36 },
      { name: "포레스트", holes: 9, par: 36 },
    ]);
    // 27홀은 자동 확정하지 않음 → 전반·후반을 직접 고른다
    expect(onPick).not.toHaveBeenCalled();
    await press("전반 레이크");
    await press("후반 힐");
    await press("누리레이크GC · 레이크/힐 선택");
    await waitFor(() => expect(onPick).toHaveBeenCalled());
    expect(onPick.mock.calls[0][0].combo).toEqual({
      label: "누리레이크GC · 레이크/힐",
      holes: 18,
      par: 72,
    });
  });

  it("홀 합계가 공공데이터와 다르면 경고만 하고 등록은 된다", async () => {
    mockAddCourses.mockResolvedValue([]);
    await renderSheet();
    await openNuriRegister();
    await press("코스 3 지우기");
    expect(screen.getByText("합계 18홀")).toBeTruthy();
    expect(screen.getByText(/공공데이터는 27홀이에요/)).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("코스 1 이름"), "레이크");
    await fireEvent.changeText(screen.getByLabelText("코스 2 이름"), "힐");
    await press("등록하고 고르기");
    await waitFor(() => expect(mockAddCourses).toHaveBeenCalled());
  });

  it("이름이 비었거나 겹치면 줄 아래에 알려 주고 보내지 않는다", async () => {
    await renderSheet();
    await openNuriRegister();
    await fireEvent.changeText(screen.getByLabelText("코스 1 이름"), "레이크");
    await fireEvent.changeText(screen.getByLabelText("코스 2 이름"), "레이크");
    await press("등록하고 고르기");
    expect(screen.getByText("같은 이름의 코스가 있어요")).toBeTruthy();
    expect(screen.getByText("코스 이름을 1–20자로 넣어 주세요")).toBeTruthy();
    expect(mockAddCourses).not.toHaveBeenCalled();
  });

  it("18홀로 바꾸면 파가 72로 바뀐다", async () => {
    await renderSheet();
    await openNuriRegister();
    await fireEvent.changeText(screen.getByLabelText("코스 1 홀 수"), "18");
    expect(screen.getByLabelText("코스 1 파").props.value).toBe("72");
  });

  it("TC-GV-04 이미 코스가 있다는 서버 오류는 수정 제안으로 안내", async () => {
    mockAddCourses.mockRejectedValue(new GolfContribFailed("hasCourses"));
    await renderSheet();
    await openNuriRegister();
    await fireEvent.changeText(screen.getByLabelText("코스 1 이름"), "레이크");
    await fireEvent.changeText(screen.getByLabelText("코스 2 이름"), "힐");
    await fireEvent.changeText(screen.getByLabelText("코스 3 이름"), "숲");
    await press("등록하고 고르기");
    expect(await screen.findByText("이미 코스가 있어요. 수정 제안으로 고쳐 주세요.")).toBeTruthy();
  });

  it("회원은 코스 등록·직접 추가 대신 코스 추가 제안만 본다", async () => {
    asRole("member");
    await renderSheet();
    await fireEvent.press(await screen.findByRole("button", { name: /^누리레이크GC, / }));
    expect(screen.queryByRole("button", { name: "코스 정보 등록" })).toBeNull();
    expect(screen.queryByRole("button", { name: "직접 추가하기 ›" })).toBeNull();
    await press("코스 추가 제안하기");
    expect(screen.getByText("코스 수정 제안")).toBeTruthy();
    expect(screen.getByRole("button", { name: "코스 추가", selected: true })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "이름 바꾸기" })).toBeNull();
  });

  it("코스가 있으면 수정 제안: 밸리 이름 바꾸기를 보내면 검색으로 돌아와 보냈다고 알린다", async () => {
    mockSuggest.mockResolvedValue("s1");
    await renderSheet();
    await fireEvent.press(await screen.findByRole("button", { name: /^솔빛레이크CC, / }));
    await press("코스 정보가 틀렸나요? 수정 제안");
    expect(screen.getByText("지금 코스")).toBeTruthy();
    expect(screen.getByRole("button", { name: "이름 바꾸기", selected: true })).toBeTruthy();
    expect(screen.getByRole("button", { name: "제안 보내기" })).toBeDisabled();
    await press("어느 코스 밸리");
    await fireEvent.changeText(screen.getByLabelText("새 이름"), "밸리A");
    await press("제안 보내기");
    await waitFor(() =>
      expect(mockSuggest).toHaveBeenCalledWith(SOL_ID, {
        kind: "rename",
        courseId: VALLEY_ID,
        name: "밸리A",
        note: "",
      }),
    );
    expect(await screen.findByText("제안을 보냈어요. 운영팀이 확인하면 반영돼요.")).toBeTruthy();
  });

  it("TC-GV-06 하루 10건을 넘으면 오늘은 더 보낼 수 없다고 알린다", async () => {
    mockSuggest.mockRejectedValue(new GolfContribFailed("rateLimited"));
    await renderSheet();
    await fireEvent.press(await screen.findByRole("button", { name: /^솔빛레이크CC, / }));
    await press("코스 정보가 틀렸나요? 수정 제안");
    await press("폐업");
    await press("제안 보내기");
    expect(await screen.findByText("오늘은 더 보낼 수 없어요. 하루 10건까지예요.")).toBeTruthy();
  });

  it("직접 추가하기: 검색어가 이름에 들어가고, 필드는 추가 뒤 바로 코스 등록으로", async () => {
    mockAddVenue.mockResolvedValue({
      ...NURI,
      id: NEW_ID,
      name: "새솔CC",
      sido: "경기",
      sigungu: "포천시",
      holes_total: 18,
      ownership: null,
      verified: false,
    });
    await renderSheet();
    await fireEvent.changeText(screen.getByLabelText("골프장 이름"), "새솔CC");
    await press("직접 추가하기 ›");
    expect(screen.getByText("골프장 직접 추가")).toBeTruthy();
    expect(screen.getByLabelText("골프장 이름").props.value).toBe("새솔CC");
    expect(screen.getByRole("button", { name: "추가하기" })).toBeDisabled();
    await fireEvent.changeText(screen.getByLabelText("시도"), "경기");
    await fireEvent.changeText(screen.getByLabelText("시군구"), "포천시");
    await fireEvent.changeText(screen.getByLabelText("홀 수"), "18");
    await press("추가하기");
    await waitFor(() =>
      expect(mockAddVenue).toHaveBeenCalledWith({
        name: "새솔CC",
        kind: "field",
        sido: "경기",
        sigungu: "포천시",
        holesTotal: 18,
      }),
    );
    expect(await screen.findByText("코스 정보 등록")).toBeTruthy();
    expect(screen.getByLabelText("새솔CC, 경기 포천 · 18홀, 확인 전")).toBeTruthy();
    expect(screen.getByLabelText("코스 1 홀 수").props.value).toBe("18");
  });

  it("이미 있는 골프장이면 검색에서 찾기로 돌아간다", async () => {
    mockAddVenue.mockRejectedValue(new GolfContribFailed("duplicate", SOL_ID));
    await renderSheet();
    await fireEvent.changeText(screen.getByLabelText("골프장 이름"), "솔빛레이크");
    await press("직접 추가하기 ›");
    await fireEvent.changeText(screen.getByLabelText("시도"), "경기");
    await fireEvent.changeText(screen.getByLabelText("홀 수"), "27");
    await press("추가하기");
    expect(await screen.findByText("이미 있는 골프장이에요.")).toBeTruthy();
    await press("검색에서 찾기");
    expect(screen.getByText("골프장 고르기")).toBeTruthy();
    expect(screen.getByLabelText("골프장 이름").props.value).toBe("솔빛레이크");
  });
});
