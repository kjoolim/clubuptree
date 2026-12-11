import { renderHook, act, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { LightThemeScope, ThemeProvider, useTheme } from "../theme";

function wrapper({ children }: { children: ReactNode }) {
  return <ThemeProvider initialMode="light">{children}</ThemeProvider>;
}

describe("useTheme", () => {
  it("라이트 팔레트의 brand 색을 돌려준다", async () => {
    const { result } = await renderHook(() => useTheme(), { wrapper });
    await waitFor(() => {
      expect(result.current.scheme).toBe("light");
    });
    expect(result.current.colors.brand).toBe("#1e7a4c");
  });

  it("다크로 전환하면 dark 팔레트를 쓴다", async () => {
    const { result } = await renderHook(() => useTheme(), { wrapper });
    await act(async () => {
      result.current.setMode("dark");
    });
    await waitFor(() => {
      expect(result.current.scheme).toBe("dark");
    });
    expect(result.current.colors.brand).toBe("#4cc38a");
  });

  it("LightThemeScope 안은 바깥이 다크여도 라이트 (T-010c 로그인 전 화면)", async () => {
    const { result } = await renderHook(() => useTheme(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <ThemeProvider initialMode="dark">
          <LightThemeScope>{children}</LightThemeScope>
        </ThemeProvider>
      ),
    });
    await waitFor(() => {
      expect(result.current.scheme).toBe("light");
    });
    expect(result.current.colors.bg).toBe("#f6f8f6");
  });
});
