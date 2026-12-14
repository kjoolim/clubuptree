import { z } from 'zod';

import { keyValueStore } from '../../lib/platform/keyValueStore';

// 화면 모드·글자 크기는 이 기기에만 저장한다. 적용은 DisplayPrefsSync + ThemeProvider (T-092)
export const THEME_MODES = ['system', 'light', 'dark'] as const;
export const TEXT_SIZES = ['normal', 'large'] as const;

export type ThemeModePref = (typeof THEME_MODES)[number];
export type TextSizePref = (typeof TEXT_SIZES)[number];

export type DisplayPrefs = { themeMode: ThemeModePref; textSize: TextSizePref };

const KEY = 'clubuptree:displayPrefs';

const schema = z.object({
  themeMode: z.enum(THEME_MODES).catch('system'),
  textSize: z.enum(TEXT_SIZES).catch('normal'),
});

export const DEFAULT_DISPLAY_PREFS: DisplayPrefs = { themeMode: 'system', textSize: 'normal' };

export async function loadDisplayPrefs(): Promise<DisplayPrefs> {
  try {
    const raw = await keyValueStore.getItem(KEY);
    if (!raw) return DEFAULT_DISPLAY_PREFS;
    return schema.parse(JSON.parse(raw));
  } catch {
    return DEFAULT_DISPLAY_PREFS;
  }
}

export async function saveDisplayPrefs(prefs: DisplayPrefs): Promise<void> {
  await keyValueStore.setItem(KEY, JSON.stringify(prefs));
}
