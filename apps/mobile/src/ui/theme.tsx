import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useColorScheme as useSystemColorScheme } from "react-native";

import { colors, radius, shadow, size, space, type ColorName } from "./tokens";
import {
  resolveTextScale,
  scaleTextTokens,
  type TextSizePref,
} from "./textScale";

export type ThemeMode = "light" | "dark" | "system";
export type ResolvedScheme = "light" | "dark";
export type ThemeColors = (typeof colors)[ResolvedScheme];
export type { TextSizePref };

/**
 * 파일럿 동안 라이트 고정 (06_DESIGN_SYSTEM §5, 2026-12-13).
 * `false`로 바꾸면 다크·시스템 모드가 다시 동작한다. 다크 토큰·ThemeMode는 유지.
 */
export const PILOT_LOCK_LIGHT_THEME = true;

export type Theme = {
  scheme: ResolvedScheme;
  mode: ThemeMode;
  setMode: (mode: ThemeMode) => void;
  /** 글자 크기 설정 (T-092, UX-05) */
  textSize: TextSizePref;
  setTextSize: (size: TextSizePref) => void;
  /** 적용 중인 글자 배율 (큰 글자·시스템 확대 반영) */
  textScale: number;
  colors: ThemeColors;
  space: typeof space;
  size: typeof size;
  radius: typeof radius;
  text: ReturnType<typeof scaleTextTokens>;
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

export function resolveScheme(
  mode: ThemeMode,
  system: "light" | "dark" | null | undefined,
  lockLight: boolean = PILOT_LOCK_LIGHT_THEME,
): ResolvedScheme {
  if (lockLight) return "light";
  if (mode === "system") {
    return system === "dark" ? "dark" : "light";
  }
  return mode;
}

function defaultInitialMode(lockLight: boolean = PILOT_LOCK_LIGHT_THEME): ThemeMode {
  return lockLight ? "light" : "system";
}

export function ThemeProvider({
  children,
  initialMode,
  initialTextSize = "normal",
  /** 테스트·미리보기에서만 덮어쓴다. 기본은 PILOT_LOCK_LIGHT_THEME */
  lockLightTheme = PILOT_LOCK_LIGHT_THEME,
}: {
  children: ReactNode;
  initialMode?: ThemeMode;
  initialTextSize?: TextSizePref;
  lockLightTheme?: boolean;
}) {
  const system = useSystemColorScheme();
  const [mode, setModeState] = useState<ThemeMode>(
    () => initialMode ?? defaultInitialMode(lockLightTheme),
  );
  const [textSize, setTextSizeState] = useState<TextSizePref>(initialTextSize);

  const setMode = useCallback((next: ThemeMode) => {
    setModeState(next);
  }, []);

  const setTextSize = useCallback((next: TextSizePref) => {
    setTextSizeState(next);
  }, []);

  const value = useMemo<Theme>(() => {
    const scheme = resolveScheme(mode, system, lockLightTheme);
    const palette: ThemeColors = colors[scheme];
    const textScale = resolveTextScale(textSize);
    return {
      scheme,
      mode,
      setMode,
      textSize,
      setTextSize,
      textScale,
      colors: palette,
      space,
      size,
      radius,
      text: scaleTextTokens(textScale),
      shadow: {
        card: shadow.card[scheme],
        float: shadow.float[scheme],
      },
      color: (name) => palette[name],
    };
  }, [lockLightTheme, mode, setMode, setTextSize, system, textSize]);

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
