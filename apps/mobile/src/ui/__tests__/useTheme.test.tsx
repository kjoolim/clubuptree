import { renderHook, act, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";

import {
  LightThemeScope,
  resolveScheme,
  ThemeProvider,
  useTheme,
} from "../theme";

function wrapper({ children }: { children: ReactNode }) {
  return <ThemeProvider>{children}</ThemeProvider>;
}

describe("resolveScheme (파일럿 라이트 고정, 06 §5)", () => {
  it("잠금이면 시스템이 dark·mode가 dark여도 light", () => {
    expect(resolveScheme("system", "dark", true)).toBe("light");
    expect(resolveScheme("dark", "dark", true)).toBe("light");
    expect(resolveScheme("light", "dark", true)).toBe("light");
  });

  it("잠금 해제면 system+dark → dark, dark 모드 → dark", () => {
    expect(resolveScheme("system", "dark", false)).toBe("dark");
    expect(resolveScheme("dark", "light", false)).toBe("dark");
    expect(resolveScheme("system", "light", false)).toBe("light");
  });
});

describe("useTheme", () => {
  it("기본 ThemeProvider는 scheme===light (시스템이 dark여도 잠금)", async () => {
    const { result } = await renderHook(() => useTheme(), { wrapper });
    await waitFor(() => {
      expect(result.current.scheme).toBe("light");
    });
    expect(result.current.mode).toBe("light");
    expect(result.current.colors.brand).toBe("#1f5c45");
    expect(result.current.colors.bg).toBe("#f7f5f0");
    expect(result.current.colors.lineSoft).toBe("#efebe2");
    expect(result.current.radius.card).toBe(18);
  });

  it("라이트 고정 중 setMode('dark')를 호출해도 scheme은 light", async () => {
    const { result } = await renderHook(() => useTheme(), { wrapper });
    await act(async () => {
      result.current.setMode("dark");
    });
    await waitFor(() => {
      expect(result.current.mode).toBe("dark");
      expect(result.current.scheme).toBe("light");
    });
    expect(result.current.colors.brand).toBe("#1f5c45");
  });

  it("lockLightTheme=false면 다크 팔레트를 쓸 수 있다 (재개용)", async () => {
    const { result } = await renderHook(() => useTheme(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <ThemeProvider initialMode="light" lockLightTheme={false}>
          {children}
        </ThemeProvider>
      ),
    });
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
        <ThemeProvider initialMode="dark" lockLightTheme={false}>
          <LightThemeScope>{children}</LightThemeScope>
        </ThemeProvider>
      ),
    });
    await waitFor(() => {
      expect(result.current.scheme).toBe("light");
    });
    expect(result.current.colors.bg).toBe("#f7f5f0");
  });

  it("큰 글자(textSize=large)면 textScale 1.3이고 body가 커진다 (T-092)", async () => {
    const { result } = await renderHook(() => useTheme(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <ThemeProvider initialTextSize="large">{children}</ThemeProvider>
      ),
    });
    await waitFor(() => {
      expect(result.current.textScale).toBe(1.3);
    });
    expect(result.current.text.body.fontSize).toBe(Math.round(17 * 1.3));
    await act(async () => {
      result.current.setTextSize("normal");
    });
    await waitFor(() => {
      expect(result.current.textScale).toBe(1);
      expect(result.current.text.body.fontSize).toBe(17);
    });
  });
});
