import { useEffect } from 'react';

import { useTheme, type ThemeMode } from '../../ui/theme';
import { loadDisplayPrefs, type ThemeModePref } from './preferences';

function toThemeMode(pref: ThemeModePref, lockLight: boolean): ThemeMode {
  if (lockLight && pref === 'system') return 'light';
  return pref;
}

/**
 * 기기 표시 설정(화면 모드·글자 크기)을 ThemeProvider에 반영한다 (T-092, T-010b).
 * 파일럿은 라이트 고정이므로 themeMode는 저장만 하고 scheme은 light를 유지한다.
 */
export function DisplayPrefsSync() {
  const { setMode, setTextSize } = useTheme();

  useEffect(() => {
    let alive = true;
    void loadDisplayPrefs().then((prefs) => {
      if (!alive) return;
      setMode(toThemeMode(prefs.themeMode, true));
      setTextSize(prefs.textSize);
    });
    return () => {
      alive = false;
    };
  }, [setMode, setTextSize]);

  return null;
}
