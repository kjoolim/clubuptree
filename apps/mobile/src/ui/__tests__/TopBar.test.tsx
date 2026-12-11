import { fireEvent, render } from "@testing-library/react-native";

import { useClubStore } from "../../features/club/clubStore";
import { setLocale } from "../../lib/i18n";
import { ThemeProvider } from "../theme";
import { TopBar } from "../TopBar";

const mockPush = jest.fn();

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush }),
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

  it("프로필 아바타를 누르면 내 정보(/me)로 간다 (T-010b)", async () => {
    mockPush.mockClear();
    const { getByRole } = await render(
      <ThemeProvider>
        <TopBar level={7} />
      </ThemeProvider>,
    );
    await fireEvent.press(getByRole("button", { name: "내 프로필, 레벨 7" }));
    expect(mockPush).toHaveBeenCalledWith("/me");
  });

  it("알림·클럽 전환은 문자 기호가 아니라 선 아이콘 (목업 Main 종·chevron)", async () => {
    const { queryByText, toJSON } = await render(
      <ThemeProvider>
        <TopBar notificationCount={1} />
      </ThemeProvider>,
    );
    expect(queryByText("◎")).toBeNull();
    expect(queryByText("▾")).toBeNull();
    const tree = JSON.stringify(toJSON());
    expect(tree).toContain("M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9");
    expect(tree).toContain("M6 9l6 6 6-6");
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
