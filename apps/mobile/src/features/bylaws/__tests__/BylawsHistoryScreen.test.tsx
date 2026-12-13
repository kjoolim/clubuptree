import { fireEvent, render } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { setLocale } from "../../../lib/i18n";
import { ThemeProvider } from "../../../ui/theme";
import { useClubStore } from "../../club/clubStore";
import { BylawsHistoryScreen } from "../screens/BylawsHistoryScreen";

const CLUB = "c1111111-1111-4111-8111-111111111111";
const V1 = "a1111111-1111-4111-8111-111111111111";
const V2 = "a2222222-2222-4222-8222-222222222222";
const mockList = jest.fn();
const mockGet = jest.fn();

jest.mock("expo-router", () => ({
  router: { push: jest.fn(), canGoBack: () => true, back: jest.fn() },
  useLocalSearchParams: () => ({}),
}));

jest.mock("../api", () => ({
  listBylawVersions: (...args: unknown[]) => mockList(...args),
  getClubBylaw: (...args: unknown[]) => mockGet(...args),
}));

const METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

describe("SCR-417 회칙 이력", () => {
  beforeAll(async () => {
    await setLocale("ko");
  });

  beforeEach(() => {
    jest.clearAllMocks();
    useClubStore.setState({
      activeClubId: CLUB,
      clubs: [{ id: CLUB, name: "위시티 굿샷", sport: "golf", role: "member", level: 1 }],
    });
    mockList.mockResolvedValue([
      { id: V2, version_no: 2, status: "active", reason: "회비" },
      { id: V1, version_no: 1, status: "superseded", reason: "첫 회칙" },
    ]);
    mockGet.mockImplementation((_club: string, versionId: string) => {
      if (versionId === V1) {
        return Promise.resolve({
          version: { id: V1, version_no: 1, status: "superseded" },
          articles: [{ ord: 1, number: "제1조", title: "목적", body: "친목", chapter: "제1장 총칙" }],
        });
      }
      return Promise.resolve({
        version: { id: V2, version_no: 2, status: "active" },
        articles: [{ ord: 1, number: "제1조", title: "목적", body: "친목과 건강", chapter: "제1장 총칙" }],
      });
    });
  });

  it("이력을 보여 주고 비교하면 변경 조가 나온다", async () => {
    const { findByRole, getByRole, findByText, getByText } = await render(
      <SafeAreaProvider initialMetrics={METRICS}>
        <ThemeProvider>
          <BylawsHistoryScreen />
        </ThemeProvider>
      </SafeAreaProvider>,
    );
    expect(await findByRole("button", { name: /2판 보기/ })).toBeTruthy();
    fireEvent.press(getByRole("button", { name: "비교" }));
    expect(await findByText("변경")).toBeTruthy();
    expect(getByText(/친목과 건강/)).toBeTruthy();
  });
});
