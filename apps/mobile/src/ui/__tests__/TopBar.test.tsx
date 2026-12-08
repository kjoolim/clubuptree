import { render } from "@testing-library/react-native";

import { setLocale } from "../../lib/i18n";
import { ThemeProvider } from "../theme";
import { TopBar } from "../TopBar";

describe("TopBar", () => {
  beforeEach(async () => {
    await setLocale("ko");
  });

  it("클럽 전환·알림·프로필 자리 버튼이 접근성 라벨을 가진다", async () => {
    const { getByRole } = await render(
      <ThemeProvider>
        <TopBar notificationCount={3} level={12} />
      </ThemeProvider>,
    );

    expect(getByRole("button", { name: "클럽 전환" })).toBeTruthy();
    expect(getByRole("button", { name: "알림 3건" })).toBeTruthy();
    expect(getByRole("button", { name: "내 프로필, 레벨 12" })).toBeTruthy();
  });
});
