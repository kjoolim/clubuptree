import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import { setLocale } from "../../../lib/i18n";
import { ThemeProvider } from "../../../ui/theme";
import { GolfStartSettings } from "../components/GolfStartSettings";

const CLUB = "c1111111-1111-4111-8111-111111111111";
const mockGet = jest.fn();
const mockUpdate = jest.fn();

jest.mock("../api", () => ({
  ...jest.requireActual("../api"),
  getGolfStartDefaults: (...args: unknown[]) => mockGet(...args),
  updateGolfStartDefaults: (...args: unknown[]) => mockUpdate(...args),
}));

const base = { teeIntervalMin: 7, splitMinGroups: 5, courseLabels: ["OUT", "IN"] as const, genderMixDefault: "any" as const };

async function renderIt(onError = jest.fn(), onChange = jest.fn()) {
  await render(
    <ThemeProvider>
      <GolfStartSettings clubId={CLUB} onError={onError} onChange={onChange} />
    </ThemeProvider>,
  );
  await screen.findByText("티 간격");
  return onError;
}

describe("SCR-424 골프 출발 기본값 (FR-B18)", () => {
  beforeAll(async () => {
    await setLocale("ko");
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockGet.mockResolvedValue(base);
  });

  it("클럽 기본값(7분, 5조 이상, OUT/IN)을 보여준다", async () => {
    await renderIt();
    expect(mockGet).toHaveBeenCalledWith(CLUB);
    expect(screen.getByText("7분")).toBeTruthy();
    expect(screen.getByText("5조 이상")).toBeTruthy();
    expect(screen.getByLabelText("첫 번째 코스 이름").props.value).toBe("OUT");
    expect(screen.getByLabelText("두 번째 코스 이름").props.value).toBe("IN");
  });

  it("티 간격·두 코스 기준을 한 단계씩 바꿔 저장한다", async () => {
    mockUpdate.mockResolvedValueOnce({ ...base, teeIntervalMin: 8 });
    const onChange = jest.fn();
    await renderIt(jest.fn(), onChange);
    await fireEvent.press(screen.getByRole("button", { name: "티 간격 1분 늘리기" }));
    await waitFor(() => expect(mockUpdate).toHaveBeenCalledWith(CLUB, { teeIntervalMin: 8 }));
    await screen.findByText("8분");
    expect(onChange).toHaveBeenLastCalledWith({ ...base, teeIntervalMin: 8 });

    mockUpdate.mockResolvedValueOnce({ ...base, teeIntervalMin: 8, splitMinGroups: 4 });
    await fireEvent.press(screen.getByRole("button", { name: "두 코스 출발 기준 1조 줄이기" }));
    await waitFor(() => expect(mockUpdate).toHaveBeenLastCalledWith(CLUB, { splitMinGroups: 4 }));
    await screen.findByText("4조 이상");
  });

  it("범위 끝에서는 더 줄이거나 늘릴 수 없다", async () => {
    mockGet.mockResolvedValue({ ...base, teeIntervalMin: 5, splitMinGroups: 30 });
    await renderIt();
    expect(screen.getByRole("button", { name: "티 간격 1분 줄이기" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "두 코스 출발 기준 1조 늘리기" })).toBeDisabled();
  });

  it("코스 이름은 입력을 마치면 저장하고, 비우면 원래 이름으로 되돌린다", async () => {
    mockUpdate.mockResolvedValueOnce({ ...base, courseLabels: ["동", "IN"] });
    await renderIt();
    const first = screen.getByLabelText("첫 번째 코스 이름");
    await fireEvent.changeText(first, " 동 ");
    await fireEvent(first, "blur");
    await waitFor(() =>
      expect(mockUpdate).toHaveBeenCalledWith(CLUB, { courseLabels: ["동", "IN"] }),
    );

    const second = screen.getByLabelText("두 번째 코스 이름");
    await fireEvent.changeText(second, "   ");
    await fireEvent(second, "blur");
    expect(mockUpdate).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText("두 번째 코스 이름").props.value).toBe("IN");
  });

  it("저장에 실패하면 알린다", async () => {
    mockUpdate.mockRejectedValueOnce(new Error("VALIDATION_FAILED"));
    const onError = await renderIt();
    await fireEvent.press(screen.getByRole("button", { name: "티 간격 1분 늘리기" }));
    await waitFor(() => expect(onError).toHaveBeenCalled());
  });
});
