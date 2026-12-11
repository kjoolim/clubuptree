import { keyValueStore } from '../../../lib/platform/keyValueStore';
import { DEFAULT_DISPLAY_PREFS, loadDisplayPrefs, saveDisplayPrefs } from '../preferences';

describe('화면 모드·글자 크기 저장 (T-010b)', () => {
  beforeEach(async () => {
    await keyValueStore.clear();
  });

  it('저장한 값이 없으면 시스템 설정·보통', async () => {
    await expect(loadDisplayPrefs()).resolves.toEqual(DEFAULT_DISPLAY_PREFS);
  });

  it('저장한 값을 다시 읽는다', async () => {
    await saveDisplayPrefs({ themeMode: 'dark', textSize: 'large' });
    await expect(loadDisplayPrefs()).resolves.toEqual({ themeMode: 'dark', textSize: 'large' });
  });

  it('알 수 없는 값이나 깨진 값은 기본값으로 읽는다', async () => {
    await keyValueStore.setItem('clubuptree:displayPrefs', JSON.stringify({ themeMode: 'neon', textSize: 'large' }));
    await expect(loadDisplayPrefs()).resolves.toEqual({ themeMode: 'system', textSize: 'large' });
    await keyValueStore.setItem('clubuptree:displayPrefs', '{');
    await expect(loadDisplayPrefs()).resolves.toEqual(DEFAULT_DISPLAY_PREFS);
  });
});
