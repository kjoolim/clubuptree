import { render, screen } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { setLocale } from "../../../lib/i18n";
import { ThemeProvider } from "../../../ui/theme";
import { StoragePlansScreen } from "../screens/StoragePlansScreen";

jest.mock("expo-router", () => ({
  router: {
    canGoBack: () => true,
    back: jest.fn(),
    replace: jest.fn(),
    push: jest.fn(),
  },
}));

async function renderScreen() {
  return render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <ThemeProvider>
        <StoragePlansScreen />
      </ThemeProvider>
    </SafeAreaProvider>,
  );
}

describe("StoragePlansScreen (SCR-423 / T-074)", () => {
  beforeEach(async () => {
    await setLocale("ko");
  });

  it("무료·용량 팩과 파일럿 결제 안내를 보여 준다", async () => {
    await renderScreen();
    expect(
      screen.getByText(
        "결제는 파일럿 이후에 열려요. 지금은 기본 5GB와 운영자가 켠 용량 팩만 적용돼요",
      ),
    ).toBeTruthy();
    expect(screen.getByLabelText("무료")).toBeTruthy();
    expect(screen.getByLabelText("추가 20GB")).toBeTruthy();
    expect(screen.getByLabelText("추가 50GB")).toBeTruthy();
    expect(screen.getByLabelText("추가 100GB")).toBeTruthy();
    expect(screen.getByText(/월 1,900원/)).toBeTruthy();
    expect(screen.getByText(/월 3,900원/)).toBeTruthy();
    expect(screen.getByText(/월 6,900원/)).toBeTruthy();
    expect(screen.queryByText("플러스")).toBeNull();
    expect(screen.queryByText("프로")).toBeNull();
  });
});
