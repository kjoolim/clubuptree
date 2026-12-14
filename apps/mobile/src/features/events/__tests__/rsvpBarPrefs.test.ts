import { keyValueStore } from '../../../lib/platform/keyValueStore';
import { DEFAULT_RSVP_BAR_PREFS, loadRsvpBarPrefs, saveRsvpBarPrefs } from '../rsvpBarPrefs';

describe('참석 응답 바 숨김 설정 (CLU-163)', () => {
  beforeEach(async () => {
    await keyValueStore.clear();
  });

  it('저장한 값이 없으면 숨기지 않는다', async () => {
    await expect(loadRsvpBarPrefs()).resolves.toEqual(DEFAULT_RSVP_BAR_PREFS);
  });

  it('숨김을 저장하고 다시 읽는다', async () => {
    await saveRsvpBarPrefs({ hidden: true });
    await expect(loadRsvpBarPrefs()).resolves.toEqual({ hidden: true });
  });

  it('깨진 값은 기본값으로 읽는다', async () => {
    await keyValueStore.setItem('clubuptree:rsvpBarPrefs', '{');
    await expect(loadRsvpBarPrefs()).resolves.toEqual(DEFAULT_RSVP_BAR_PREFS);
  });
});
