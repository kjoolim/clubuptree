import { fireEvent, render } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { setLocale } from "../../../lib/i18n";
import { ThemeProvider } from "../../../ui/theme";
import { useClubStore } from "../../club/clubStore";
import { BylawsEditScreen } from "../screens/BylawsEditScreen";

const CLUB = "c1111111-1111-4111-8111-111111111111";
const mockGet = jest.fn();
const mockSave = jest.fn();
const mockActivate = jest.fn();

jest.mock("expo-router", () => ({
  router: { push: jest.fn(), canGoBack: () => true, back: jest.fn(), replace: jest.fn() },
  useLocalSearchParams: () => ({}),
}));

jest.mock("../api", () => ({
  getClubBylaw: (...args: unknown[]) => mockGet(...args),
  saveBylawDraft: (...args: unknown[]) => mockSave(...args),
  activateBylaw: (...args: unknown[]) => mockActivate(...args),
}));

const METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

describe("SCR-416 회칙 편집", () => {
  beforeAll(async () => {
    await setLocale("ko");
  });

  beforeEach(() => {
    jest.clearAllMocks();
    useClubStore.setState({
      activeClubId: CLUB,
      clubs: [{ id: CLUB, name: "위시티 굿샷", sport: "golf", role: "owner", level: 1 }],
    });
    mockGet.mockResolvedValue({ version: null, articles: [] });
    mockSave.mockResolvedValue("a1111111-1111-4111-8111-111111111111");
  });

  it("표준 템플릿을 불러와 조가 생긴다", async () => {
    const { getByRole, findByDisplayValue } = await render(
      <SafeAreaProvider initialMetrics={METRICS}>
        <ThemeProvider>
          <BylawsEditScreen />
        </ThemeProvider>
      </SafeAreaProvider>,
    );
    fireEvent.press(getByRole("button", { name: "표준 템플릿 불러오기" }));
    expect(await findByDisplayValue("목적")).toBeTruthy();
    expect(getByRole("button", { name: "바로 시행" })).toBeTruthy();
    expect(getByRole("button", { name: "투표에 부치기" })).toBeTruthy();
  });

  it("회원에게는 고칠 수 없다고 알려 준다", async () => {
    useClubStore.setState({
      activeClubId: CLUB,
      clubs: [{ id: CLUB, name: "위시티 굿샷", sport: "golf", role: "member", level: 1 }],
    });
    const { findByText } = await render(
      <SafeAreaProvider initialMetrics={METRICS}>
        <ThemeProvider>
          <BylawsEditScreen />
        </ThemeProvider>
      </SafeAreaProvider>,
    );
    expect(await findByText("운영진만 회칙을 고칠 수 있어요")).toBeTruthy();
  });
});
