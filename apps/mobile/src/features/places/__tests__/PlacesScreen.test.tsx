import { fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { setLocale } from "../../../lib/i18n";
import { ThemeProvider } from "../../../ui/theme";
import { useClubStore } from "../../club/clubStore";
import type { Place } from "../api";
import { PlaceEditScreen } from "../screens/PlaceEditScreen";
import { PlacesScreen } from "../screens/PlacesScreen";

const CLUB = "c1111111-1111-4111-8111-111111111111";
const SOL = "f1111111-1111-4111-8111-111111111111";
const SKY = "f2222222-2222-4222-8222-222222222222";
const SCREEN_PLACE = "f3333333-3333-4333-8333-333333333333";
const OLD = "f4444444-4444-4444-8444-444444444444";

const mockList = jest.fn();
const mockCount = jest.fn();
const mockUpsert = jest.fn();
const mockSetDefault = jest.fn();
const mockArchive = jest.fn();
const mockPush = jest.fn();
const mockBack = jest.fn();
let mockParams: { id?: string } = {};

jest.mock("expo-router", () => ({
  router: {
    push: (...args: unknown[]) => mockPush(...args),
    back: (...args: unknown[]) => mockBack(...args),
    canGoBack: () => true,
    replace: jest.fn(),
  },
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (cb: () => void) => {
    const { useEffect } = jest.requireActual<typeof import("react")>("react");
    useEffect(cb, [cb]);
  },
}));

jest.mock("../api", () => ({
  listPlaces: (...args: unknown[]) => mockList(...args),
  countFuturePlaceEvents: (...args: unknown[]) => mockCount(...args),
  upsertPlace: (...args: unknown[]) => mockUpsert(...args),
  setDefaultPlace: (...args: unknown[]) => mockSetDefault(...args),
  archivePlace: (...args: unknown[]) => mockArchive(...args),
}));

function place(id: string, name: string, over: Partial<Place> = {}): Place {
  return {
    id,
    club_id: CLUB,
    name,
    map_url: null,
    note: null,
    course_labels: null,
    golf_venue_id: null,
    is_default: false,
    sort: 0,
    archived_at: null,
    ...over,
  };
}

const PLACES = [
  place(SOL, "솔빛CC", {
    is_default: true,
    map_url: "https://map.kakao.com/?q=sol",
    course_labels: ["OUT", "IN"],
  }),
  place(SKY, "하늘숲CC", { map_url: "https://map.kakao.com/?q=sky", sort: 1 }),
  place(SCREEN_PLACE, "위시티 스크린 연습장", { note: "연습 모임", sort: 2 }),
  place(OLD, "옛 연습장", { archived_at: "2026-01-01T00:00:00Z", sort: 3 }),
];

function setClub(role: "owner" | "member" = "owner", sport: "golf" | "jokgu" = "golf") {
  useClubStore.setState({
    activeClubId: CLUB,
    clubs: [{ id: CLUB, name: "굿샷", sport, role, level: 1 }],
  });
}

async function renderUi(ui: React.ReactElement) {
  await render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <ThemeProvider>{ui}</ThemeProvider>
    </SafeAreaProvider>,
  );
}

describe("SCR-438 장소 관리 (T-020b)", () => {
  beforeAll(async () => {
    await setLocale("ko");
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockParams = {};
    setClub();
    mockList.mockResolvedValue(PLACES);
    mockCount.mockResolvedValue(5);
    mockUpsert.mockResolvedValue(SKY);
    mockSetDefault.mockResolvedValue(undefined);
    mockArchive.mockResolvedValue(undefined);
  });

  it("목업 순서: 자주 쓰는 장소(기본 먼저) → + 장소 추가 → 기본 장소를 바꾸면 → 보관한 장소 n개", async () => {
    await renderUi(<PlacesScreen />);
    expect(await screen.findByRole("header", { name: "자주 쓰는 장소" })).toBeTruthy();
    expect(screen.getByRole("header", { name: "장소 관리" })).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "솔빛CC, 기본, 지도 링크 있음 · 코스 OUT/IN" }),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "하늘숲CC, 지도 링크 있음" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "위시티 스크린 연습장, 연습 모임" })).toBeTruthy();
    expect(screen.queryByText("옛 연습장")).toBeNull();
    expect(screen.getByRole("button", { name: "장소 추가" })).toBeTruthy();
    expect(screen.getByRole("header", { name: "기본 장소를 바꾸면" })).toBeTruthy();
    expect(screen.getByText("새로 만드는 일정부터 적용돼요.")).toBeTruthy();
    expect(screen.getByText(/이미 만든 앞으로의 일정 5개에도/)).toBeTruthy();
    expect(screen.getByRole("header", { name: "보관한 장소 1개" })).toBeTruthy();
    expect(mockCount).toHaveBeenCalledWith(CLUB, SOL, expect.any(Date));
  });

  it("줄을 누르면 수정, + 장소 추가는 새 장소", async () => {
    await renderUi(<PlacesScreen />);
    await fireEvent.press(await screen.findByRole("button", { name: /^하늘숲CC/ }));
    expect(mockPush).toHaveBeenCalledWith(`/club/place-edit?id=${SKY}`);
    await fireEvent.press(screen.getByRole("button", { name: "장소 추가" }));
    expect(mockPush).toHaveBeenLastCalledWith("/club/place-edit");
  });

  it("회원은 보기만 한다", async () => {
    setClub("member");
    await renderUi(<PlacesScreen />);
    await screen.findByText("솔빛CC");
    expect(screen.queryByRole("button", { name: "장소 추가" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^솔빛CC/ })).toBeNull();
  });

  it("장소가 없으면 빈 상태, 20개면 추가를 막는다", async () => {
    mockList.mockResolvedValueOnce([]);
    await renderUi(<PlacesScreen />);
    expect(await screen.findByText("자주 쓰는 장소가 아직 없어요")).toBeTruthy();
    expect(mockCount).not.toHaveBeenCalled();
  });

  it("20개면 [+ 장소 추가]를 끄고 안내한다", async () => {
    mockList.mockResolvedValueOnce(
      Array.from({ length: 20 }, (_, i) =>
        place(`f0000000-0000-4000-8000-${String(i).padStart(12, "0")}`, `장소 ${i}`, {
          is_default: i === 0,
        }),
      ),
    );
    await renderUi(<PlacesScreen />);
    expect(await screen.findByText(/장소는 20개까지 저장해요/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "장소 추가" })).toBeDisabled();
  });

  it("불러오기 실패 → 안내와 다시 불러오기", async () => {
    mockList.mockRejectedValueOnce(new Error("x"));
    await renderUi(<PlacesScreen />);
    expect(await screen.findByText("장소를 불러오거나 저장하지 못했어요")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "다시 불러오기" }));
    expect(await screen.findByText("솔빛CC")).toBeTruthy();
  });
});

describe("SCR-438 장소 추가·수정 (T-020b)", () => {
  beforeAll(async () => {
    await setLocale("ko");
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockParams = {};
    setClub();
    mockList.mockResolvedValue(PLACES);
    mockCount.mockResolvedValue(5);
    mockUpsert.mockResolvedValue(SKY);
    mockSetDefault.mockResolvedValue(undefined);
    mockArchive.mockResolvedValue(undefined);
  });

  it("새 장소: 이름·링크·코스를 저장하고 돌아간다", async () => {
    await renderUi(<PlaceEditScreen />);
    await waitFor(() => expect(mockList).toHaveBeenCalled());
    expect(screen.getByRole("header", { name: "장소 추가" })).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("장소 이름"), "새 골프장");
    await fireEvent.changeText(screen.getByLabelText("지도 링크"), "https://map.kakao.com/?q=new");
    await fireEvent.changeText(screen.getByLabelText("첫째 코스 이름"), "동");
    await fireEvent.changeText(screen.getByLabelText("둘째 코스 이름"), "서");
    expect(screen.queryByRole("button", { name: "보관하기" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "저장" }));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(mockUpsert).toHaveBeenCalledWith({
      club_id: CLUB,
      name: "새 골프장",
      map_url: "https://map.kakao.com/?q=new",
      note: null,
      course_labels: ["동", "서"],
      golf_venue_id: null,
    });
    expect(mockCount).not.toHaveBeenCalled();
  });

  it("잘못된 지도 링크는 저장하지 않고 안내한다", async () => {
    setClub("owner", "jokgu");
    await renderUi(<PlaceEditScreen />);
    await waitFor(() => expect(mockList).toHaveBeenCalled());
    expect(screen.queryByLabelText("첫째 코스 이름")).toBeNull();
    await fireEvent.changeText(screen.getByLabelText("장소 이름"), "공원");
    await fireEvent.changeText(screen.getByLabelText("지도 링크"), "map.kakao.com");
    await fireEvent.press(screen.getByRole("button", { name: "저장" }));
    expect(screen.getByText("http:// 또는 https://로 시작하는 주소를 넣어 주세요")).toBeTruthy();
    expect(mockUpsert).not.toHaveBeenCalled();
  });

  it("이름을 고치면 앞으로의 일정 n개에도 적용할지 묻는다", async () => {
    mockParams = { id: SKY };
    await renderUi(<PlaceEditScreen />);
    await waitFor(() => expect(screen.getByDisplayValue("하늘숲CC")).toBeTruthy());
    await fireEvent.changeText(screen.getByLabelText("장소 이름"), "하늘숲컨트리클럽");
    await fireEvent.press(screen.getByRole("button", { name: "저장" }));
    expect(
      await screen.findByRole("header", { name: "앞으로의 일정 5개에도 적용할까요?" }),
    ).toBeTruthy();
    expect(mockCount).toHaveBeenCalledWith(CLUB, SKY, expect.any(Date));
    await fireEvent.press(screen.getByRole("button", { name: "5개 일정에도 적용" }));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(mockUpsert).toHaveBeenCalledWith(
      expect.objectContaining({ id: SKY, name: "하늘숲컨트리클럽" }),
      true,
    );
  });

  it("새 일정부터만을 고르면 미래 일정은 그대로 둔다", async () => {
    mockParams = { id: SKY };
    await renderUi(<PlaceEditScreen />);
    await waitFor(() => expect(screen.getByDisplayValue("하늘숲CC")).toBeTruthy());
    await fireEvent.changeText(screen.getByLabelText("지도 링크"), "https://map.kakao.com/?q=sky2");
    await fireEvent.press(screen.getByRole("button", { name: "저장" }));
    await fireEvent.press(await screen.findByRole("button", { name: "새 일정부터만" }));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(mockUpsert).toHaveBeenCalledWith(expect.objectContaining({ id: SKY }), false);
  });

  it("메모만 고치면 묻지 않고 저장한다", async () => {
    mockParams = { id: SKY };
    await renderUi(<PlaceEditScreen />);
    await waitFor(() => expect(screen.getByDisplayValue("하늘숲CC")).toBeTruthy());
    await fireEvent.changeText(screen.getByLabelText("메모"), "주말");
    await fireEvent.press(screen.getByRole("button", { name: "저장" }));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(mockCount).not.toHaveBeenCalled();
    expect(mockUpsert).toHaveBeenCalledWith(expect.objectContaining({ note: "주말" }));
  });

  it("기본 장소로 정하면 이전 기본 장소의 앞으로의 일정에도 적용할지 묻는다", async () => {
    mockParams = { id: SKY };
    await renderUi(<PlaceEditScreen />);
    await fireEvent.press(await screen.findByRole("button", { name: "기본 장소로 정하기" }));
    expect(mockCount).toHaveBeenCalledWith(CLUB, SOL, expect.any(Date));
    await fireEvent.press(await screen.findByRole("button", { name: "5개 일정에도 적용" }));
    await waitFor(() => expect(mockSetDefault).toHaveBeenCalledWith(SKY, true));
  });

  it("이미 만든 일정이 없으면 바로 기본 장소로 정한다, 기본 장소에는 버튼이 없다", async () => {
    mockParams = { id: SKY };
    mockCount.mockResolvedValue(0);
    await renderUi(<PlaceEditScreen />);
    await fireEvent.press(await screen.findByRole("button", { name: "기본 장소로 정하기" }));
    await waitFor(() => expect(mockSetDefault).toHaveBeenCalledWith(SKY));
  });

  it("보관하기는 한 번 더 묻고 보관한다", async () => {
    mockParams = { id: SOL };
    await renderUi(<PlaceEditScreen />);
    await waitFor(() => expect(screen.getByDisplayValue("솔빛CC")).toBeTruthy());
    expect(screen.queryByRole("button", { name: "기본 장소로 정하기" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "보관하기" }));
    const sheet = await screen.findByLabelText("이 장소를 보관할까요?");
    await fireEvent.press(within(sheet).getByRole("button", { name: "보관하기" }));
    await waitFor(() => expect(mockArchive).toHaveBeenCalledWith(SOL));
  });

  it("저장에 실패하면 안내를 보여 준다", async () => {
    mockUpsert.mockRejectedValueOnce(new Error("x"));
    await renderUi(<PlaceEditScreen />);
    await waitFor(() => expect(mockList).toHaveBeenCalled());
    await fireEvent.changeText(screen.getByLabelText("장소 이름"), "새 장소");
    await fireEvent.press(screen.getByRole("button", { name: "저장" }));
    expect(await screen.findByText("장소를 불러오거나 저장하지 못했어요")).toBeTruthy();
    expect(mockBack).not.toHaveBeenCalled();
  });
});
