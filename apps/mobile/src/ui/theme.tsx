import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useColorScheme as useSystemColorScheme } from "react-native";

import { colors, radius, shadow, size, space, text, type ColorName } from "./tokens";

export type ThemeMode = "light" | "dark" | "system";
export type ResolvedScheme = "light" | "dark";
export type ThemeColors = (typeof colors)[ResolvedScheme];

export type Theme = {
  scheme: ResolvedScheme;
  mode: ThemeMode;
  setMode: (mode: ThemeMode) => void;
  colors: ThemeColors;
  space: typeof space;
  size: typeof size;
  radius: typeof radius;
  text: typeof text;
  shadow: {
    card: {
      shadowColor: string;
      shadowOpacity: number;
      shadowRadius: number;
      shadowOffset: { width: number; height: number };
      elevation: number;
    };
    float: {
      shadowColor: string;
      shadowOpacity: number;
      shadowRadius: number;
      shadowOffset: { width: number; height: number };
      elevation: number;
    };
  };
  color: (name: ColorName) => string;
};

const ThemeContext = createContext<Theme | null>(null);

function resolveScheme(
  mode: ThemeMode,
  system: "light" | "dark" | null | undefined,
): ResolvedScheme {
  if (mode === "system") {
    return system === "dark" ? "dark" : "light";
  }
  return mode;
}

export function ThemeProvider({
  children,
  initialMode = "system",
}: {
  children: ReactNode;
  initialMode?: ThemeMode;
}) {
  const system = useSystemColorScheme();
  const [mode, setModeState] = useState<ThemeMode>(initialMode);

  const setMode = useCallback((next: ThemeMode) => {
    setModeState(next);
  }, []);

  const value = useMemo<Theme>(() => {
    const scheme = resolveScheme(mode, system);
    const palette: ThemeColors = colors[scheme];
    return {
      scheme,
      mode,
      setMode,
      colors: palette,
      space,
      size,
      radius,
      text,
      shadow: {
        card: shadow.card[scheme],
        float: shadow.float[scheme],
      },
      color: (name) => palette[name],
    };
  }, [mode, setMode, system]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

/** 로그인 전 화면은 시스템 다크 모드와 상관없이 라이트로 고정한다 (T-010c, 목업 Login·Landing). 로그인 후엔 설정을 따른다 */
export function LightThemeScope({ children }: { children: ReactNode }) {
  return <ThemeProvider initialMode="light">{children}</ThemeProvider>;
}

export function useTheme(): Theme {
  const theme = useContext(ThemeContext);
  if (!theme) {
    throw new Error("useTheme는 ThemeProvider 안에서만 쓸 수 있어요");
  }
  return theme;
}
