import { EMPTY_INSTALL_PROMPT_STATE } from '@clubuptree/core';

import { keyValueStore } from '../../../lib/platform/keyValueStore';
import {
  loadInstallPromptState,
  noteFirstRsvpCompleted,
  saveInstallPromptState,
  subscribeInstallPromptChange,
} from '../installPromptStorage';

describe('installPromptStorage (FR-A17)', () => {
  beforeEach(async () => {
    await keyValueStore.clear();
  });

  it('비어 있으면 빈 상태를 돌려준다', async () => {
    await expect(loadInstallPromptState()).resolves.toEqual(EMPTY_INSTALL_PROMPT_STATE);
  });

  it('깨진 JSON은 빈 상태로 본다', async () => {
    await keyValueStore.setItem('clubuptree:installPrompt', '{');
    await expect(loadInstallPromptState()).resolves.toEqual(EMPTY_INSTALL_PROMPT_STATE);
  });

  it('첫 참석 응답을 기록하고 구독자에게 알린다', async () => {
    const spy = jest.fn();
    const unsub = subscribeInstallPromptChange(spy);
    const now = 1_700_000_000_000;
    const state = await noteFirstRsvpCompleted(now);
    expect(state.firstRsvpAt).toBe(now);
    expect(spy).toHaveBeenCalled();
    await expect(loadInstallPromptState()).resolves.toEqual(state);
    // 두 번째 호출은 firstRsvpAt을 바꾸지 않는다
    const again = await noteFirstRsvpCompleted(now + 1000);
    expect(again.firstRsvpAt).toBe(now);
    unsub();
  });

  it('상태를 저장·불러온다', async () => {
    const state = {
      firstRsvpAt: 10,
      lastShownAt: 20,
      hideUntil: 30,
    };
    await saveInstallPromptState(state);
    await expect(loadInstallPromptState()).resolves.toEqual(state);
  });
});
