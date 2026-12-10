import { render, screen } from "@testing-library/react-native";

import { LineIcon } from "../LineIcon";
import { TabIcon } from "../TabIcon";
import { ThemeProvider } from "../theme";
import { colors } from "../tokens";

describe("하단 탭 아이콘·선 아이콘 (목업 Main·Record 탭 바)", () => {
  it("배지 숫자를 보여 주고, 0이면 숨긴다", async () => {
    await render(
      <ThemeProvider>
        <TabIcon name="record" focused={false} badge={2} />
      </ThemeProvider>,
    );
    expect(screen.getByText("2", { includeHiddenElements: true })).toBeTruthy();

    await screen.rerender(
      <ThemeProvider>
        <TabIcon name="record" focused={false} badge={0} />
      </ThemeProvider>,
    );
    expect(screen.queryByText("0", { includeHiddenElements: true })).toBeNull();
  });

  it("선택 탭은 채운 모양(보조 선 없이)에 브랜드색", async () => {
    const { toJSON } = await render(
      <ThemeProvider>
        <TabIcon name="record" focused />
      </ThemeProvider>,
    );
    const tree = JSON.stringify(toJSON());
    expect(tree).toContain("M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z");
    expect(tree).not.toContain("M12 20h9");
  });

  it("선 아이콘은 읽지 않는다 (라벨은 감싸는 버튼에)", async () => {
    await render(
      <ThemeProvider>
        <LineIcon name="bell" color={colors.light.ink} />
      </ThemeProvider>,
    );
    expect(screen.toJSON()).toMatchObject({ props: { accessibilityElementsHidden: true } });
  });
});
