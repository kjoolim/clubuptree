import { render } from "@testing-library/react-native";
import { View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { Button, Chip } from "../index";
import { ThemeProvider } from "../theme";

// react-native-web 0.21은 accessibilityState를 DOM에 옮기지 않는다. 웹에서 읽히도록 같은 상태를 aria-*로도 넘긴다.
// aria-selected·aria-checked·aria-busy는 네이티브 RN이 accessibilityState로 합쳐서 여기서는 볼 수 없다 → 웹 E2E에서 DOM 속성으로 확인.

async function renderUi(ui: React.ReactElement) {
  return await render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <ThemeProvider>
        <View>{ui}</View>
      </ThemeProvider>
    </SafeAreaProvider>,
  );
}

describe("고른 버튼은 웹에서 aria-pressed", () => {
  it("Button: 고른 응답은 aria-pressed, 고르지 않으면 false, 선택형이 아니면 속성 없음", async () => {
    const { getByRole } = await renderUi(
      <>
        <Button label="참석" selected onPress={() => undefined} />
        <Button label="불참" selected={false} onPress={() => undefined} />
        <Button label="저장" onPress={() => undefined} />
      </>,
    );
    expect(getByRole("button", { name: "참석" }).props["aria-pressed"]).toBe(true);
    expect(getByRole("button", { name: "불참" }).props["aria-pressed"]).toBe(false);
    expect(getByRole("button", { name: "저장" }).props).not.toHaveProperty("aria-pressed");
    expect(getByRole("button", { name: "참석" }).props.accessibilityState).toMatchObject({
      selected: true,
    });
  });

  it("Chip: 고른 칩은 aria-pressed", async () => {
    const { getByRole } = await renderUi(
      <>
        <Chip label="족구" selected />
        <Chip label="골프" />
      </>,
    );
    expect(getByRole("button", { name: "족구" }).props["aria-pressed"]).toBe(true);
    expect(getByRole("button", { name: "골프" }).props["aria-pressed"]).toBe(false);
  });
});
