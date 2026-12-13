import { fireEvent, render } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { setLocale } from "../../../lib/i18n";
import { ThemeProvider } from "../../../ui/theme";
import { useClubStore } from "../../club/clubStore";
import { BylawsViewScreen } from "../screens/BylawsViewScreen";

const CLUB = "c1111111-1111-4111-8111-111111111111";
const mockGet = jest.fn();
const mockPush = jest.fn();

jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  return {
    router: { push: (...args: unknown[]) => mockPush(...args), canGoBack: () => false, replace: jest.fn() },
    useLocalSearchParams: () => ({}),
    useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]),
  };
});

jest.mock("../api", () => ({
  getClubBylaw: (...args: unknown[]) => mockGet(...args),
}));

jest.mock("../../../lib/platform/printBylaw", () => ({
  printHtml: jest.fn(async () => "opened"),
}));

jest.mock("../../../lib/platform/shareImage", () => ({
  shareText: jest.fn(async () => "copied"),
}));

const METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

async function renderScreen() {
  return render(
    <SafeAreaProvider initialMetrics={METRICS}>
      <ThemeProvider>
        <BylawsViewScreen />
      </ThemeProvider>
    </SafeAreaProvider>,
  );
}

describe("SCR-415 회칙 보기", () => {
  beforeAll(async () => {
    await setLocale("ko");
  });

  beforeEach(() => {
    jest.clearAllMocks();
    useClubStore.setState({
      activeClubId: CLUB,
      clubs: [{ id: CLUB, name: "위시티 굿샷", sport: "golf", role: "owner", level: 1 }],
    });
    mockGet.mockResolvedValue({
      version: { id: "a1111111-1111-4111-8111-111111111111", version_no: 1, status: "active" },
      articles: [
        { ord: 1, number: "제1조", title: "목적", body: "친목을 도모한다", chapter: "제1장 총칙" },
      ],
    });
  });

  it("장·조와 검색·공유를 보여준다", async () => {
    const { findByRole, getByText, getByLabelText, getByRole } = await renderScreen();
    expect(await findByRole("header", { name: "제1조 목적" })).toBeTruthy();
    expect(getByText("제1장 총칙")).toBeTruthy();
    expect(getByLabelText("회칙 검색")).toBeTruthy();
    expect(getByRole("button", { name: "이 조항 공유" })).toBeTruthy();
    expect(getByRole("button", { name: "회칙 고치기" })).toBeTruthy();
  });

  it("검색어에 안 맞는 조는 숨긴다", async () => {
    const { findByRole, getByLabelText, findByText } = await renderScreen();
    await findByRole("header", { name: "제1조 목적" });
    fireEvent.changeText(getByLabelText("회칙 검색"), "없는말");
    expect(await findByText("찾는 조항이 없어요")).toBeTruthy();
  });
});
