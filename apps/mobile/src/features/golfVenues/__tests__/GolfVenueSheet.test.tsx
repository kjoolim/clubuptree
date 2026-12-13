import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { setLocale } from "../../../lib/i18n";
import { ThemeProvider } from "../../../ui/theme";
import { GolfVenueSheet } from "../components/GolfVenueSheet";
import { LAKE_ID, MOUNTAIN_ID, NURI, SKY, SOL } from "./fixtures";

const CLUB = "c1111111-1111-4111-8111-111111111111";
const mockSearch = jest.fn();

jest.mock("../api", () => ({
  searchGolfVenues: (...args: unknown[]) => mockSearch(...args),
}));

async function renderSheet(props: Partial<Parameters<typeof GolfVenueSheet>[0]> = {}) {
  const onPick = jest.fn();
  const onClose = jest.fn();
  await render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <ThemeProvider>
        <GolfVenueSheet visible clubId={CLUB} onPick={onPick} onClose={onClose} {...props} />
      </ThemeProvider>
    </SafeAreaProvider>,
  );
  return { onPick, onClose };
}

describe("SCR-438a 골프장 고르기 (목업 CourseSearch)", () => {
  beforeAll(async () => {
    await setLocale("ko");
  });
  beforeEach(() => {
    mockSearch.mockReset().mockResolvedValue([SOL, SKY, NURI]);
  });

  it("목업 순서: 닫기·제목 → 검색 → 필드/스크린/우리 클럽이 간 곳 → 가까운 순 결과 → 선택 버튼", async () => {
    await renderSheet();
    expect(screen.getByText("골프장 고르기")).toBeTruthy();
    expect(screen.getByRole("button", { name: "닫기" })).toBeTruthy();
    expect(screen.getByLabelText("골프장 이름")).toBeTruthy();
    expect(screen.getByRole("button", { name: "필드", selected: true })).toBeTruthy();
    expect(screen.getByRole("button", { name: "스크린", selected: false })).toBeTruthy();
    expect(screen.getByRole("button", { name: "우리 클럽이 간 곳" })).toBeTruthy();
    expect(screen.getByText("검색 결과 · 우리 동네 가까운 순")).toBeTruthy();
    expect(
      await screen.findByRole("button", { name: "솔빛레이크CC, 경기 양주 · 27홀 · 대중제" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", {
        name: "누리레이크GC, 강원 원주 · 27홀 · 회원제, 코스 정보 없음",
      }),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "골프장을 골라 주세요" })).toBeDisabled();
  });

  it("검색어·필터를 바꾸면 그 조건으로 다시 찾는다", async () => {
    await renderSheet();
    await screen.findByRole("button", { name: /솔빛레이크CC/ });
    await fireEvent.changeText(screen.getByLabelText("골프장 이름"), "레이크");
    await waitFor(() =>
      expect(mockSearch).toHaveBeenLastCalledWith({
        q: "레이크",
        kind: "field",
        clubId: CLUB,
        mineOnly: false,
      }),
    );
    await fireEvent.press(screen.getByRole("button", { name: "우리 클럽이 간 곳" }));
    await waitFor(() =>
      expect(mockSearch).toHaveBeenLastCalledWith(expect.objectContaining({ mineOnly: true })),
    );
    await fireEvent.press(screen.getByRole("button", { name: "스크린" }));
    await waitFor(() =>
      expect(mockSearch).toHaveBeenLastCalledWith(expect.objectContaining({ kind: "screen" })),
    );
    await fireEvent.press(screen.getByRole("button", { name: "검색어 지우기" }));
    expect(screen.getByLabelText("골프장 이름").props.value).toBe("");
  });

  it("TC-GV-07 27홀은 자동 A/B 없이 전반·후반을 직접 고른다", async () => {
    const { onPick } = await renderSheet();
    await fireEvent.press(await screen.findByRole("button", { name: /^솔빛레이크CC/ }));
    // 9홀 코스 3개면 비워 두고 전반부터 고른다 (후반은 전반 선택 뒤)
    expect(screen.getByRole("button", { name: "전반 레이크", selected: false })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^후반/ })).toBeNull();
    expect(screen.getByRole("button", { name: "솔빛레이크CC 선택" })).toBeDisabled();

    await fireEvent.press(screen.getByRole("button", { name: "전반 레이크" }));
    expect(screen.getByRole("button", { name: "후반 밸리", selected: false })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "후반 밸리" }));
    expect(screen.getByText("18홀 파 72")).toBeTruthy();

    await fireEvent.press(screen.getByRole("button", { name: "후반 마운틴" }));
    await fireEvent.press(
      screen.getByRole("button", { name: "솔빛레이크CC · 레이크/마운틴 선택" }),
    );
    expect(onPick).toHaveBeenCalledTimes(1);
    expect(onPick.mock.calls[0][0]).toMatchObject({
      venue: { id: SOL.id },
      front: { id: LAKE_ID },
      back: { id: MOUNTAIN_ID },
      combo: { label: "솔빛레이크CC · 레이크/마운틴", holes: 18, par: 72 },
    });

    await fireEvent.press(screen.getByRole("button", { name: "후반 마운틴" }));
    expect(screen.getByText("9홀 파 36")).toBeTruthy();
    expect(screen.getByRole("button", { name: "솔빛레이크CC · 레이크 선택" })).toBeTruthy();
  });

  it("18홀 한 코스 골프장은 코스 칩 하나, 이름은 골프장 이름만", async () => {
    const { onPick } = await renderSheet();
    await fireEvent.press(await screen.findByRole("button", { name: /^하늘레이크CC/ }));
    expect(screen.getByRole("button", { name: "코스 전체 18홀", selected: true })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^후반/ })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "하늘레이크CC 선택" }));
    expect(onPick.mock.calls[0][0].combo).toEqual({ label: "하늘레이크CC", holes: 18, par: 72 });
  });

  it("코스 정보가 없는 골프장은 골프장만 고른다", async () => {
    const { onPick } = await renderSheet();
    await fireEvent.press(await screen.findByRole("button", { name: /^누리레이크GC/ }));
    expect(
      screen.getByText("코스 정보가 아직 없어요. 홀 수와 파는 직접 정해 주세요."),
    ).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "누리레이크GC 선택" }));
    expect(onPick.mock.calls[0][0]).toMatchObject({ venue: { id: NURI.id }, combo: null });
  });

  it("결과가 없으면 한 줄 안내, 오류면 다시 시도", async () => {
    mockSearch.mockResolvedValueOnce([]);
    await renderSheet();
    expect(await screen.findByText("찾는 골프장이 없어요. 이름을 다르게 써 보세요.")).toBeTruthy();

    mockSearch.mockRejectedValueOnce(new Error("network"));
    await fireEvent.changeText(screen.getByLabelText("골프장 이름"), "x");
    expect(await screen.findByText("골프장을 불러오지 못했어요.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "다시 시도" }));
    expect(await screen.findByRole("button", { name: /^솔빛레이크CC/ })).toBeTruthy();
  });

  it("클럽이 없으면 '우리 클럽이 간 곳'을 숨긴다", async () => {
    await renderSheet({ clubId: null });
    await screen.findByRole("button", { name: /^솔빛레이크CC/ });
    expect(screen.queryByRole("button", { name: "우리 클럽이 간 곳" })).toBeNull();
    expect(screen.getByText("검색 결과")).toBeTruthy();
  });

  it("닫기를 누르면 닫는다", async () => {
    const { onClose } = await renderSheet();
    await fireEvent.press(screen.getByRole("button", { name: "닫기" }));
    expect(onClose).toHaveBeenCalled();
  });
});
