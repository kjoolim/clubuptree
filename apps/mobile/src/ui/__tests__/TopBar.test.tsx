import { render } from "@testing-library/react-native";

import { useClubStore } from "../../features/club/clubStore";
import { setLocale } from "../../lib/i18n";
import { ThemeProvider } from "../theme";
import { TopBar } from "../TopBar";

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn() }),
}));

describe("TopBar", () => {
  beforeEach(async () => {
    await setLocale("ko");
    useClubStore.setState({ activeClubId: null, clubs: [] });
  });

  it("클럽 전환·알림·프로필 자리 버튼이 접근성 라벨을 가진다", async () => {
    const { getByRole, getByText } = await render(
      <ThemeProvider>
        <TopBar notificationCount={3} level={12} />
      </ThemeProvider>,
    );

    expect(getByRole("button", { name: "클럽 전환" })).toBeTruthy();
    expect(getByText("클럽 선택")).toBeTruthy();
    expect(getByRole("button", { name: "알림 3건" })).toBeTruthy();
    expect(getByRole("button", { name: "내 프로필, 레벨 12" })).toBeTruthy();
  });

  it("activeClubId가 있으면 클럽 이름을 보여 준다", async () => {
    useClubStore.setState({
      activeClubId: "c1",
      clubs: [{ id: "c1", name: "M4 Golf Club", sport: "golf", role: "owner", level: 1 }],
    });
    const { getByText, queryByText } = await render(
      <ThemeProvider>
        <TopBar />
      </ThemeProvider>,
    );

    expect(getByText("M4 Golf Club")).toBeTruthy();
    expect(queryByText("클럽 선택")).toBeNull();
  });
});
