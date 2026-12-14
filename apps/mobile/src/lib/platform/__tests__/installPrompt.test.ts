import { installPrompt as nativeInstallPrompt } from '../installPrompt.native';
import {
  __setDeferredInstallEventForTests,
  installPrompt as webInstallPrompt,
} from '../installPrompt.web';

describe('installPrompt 어댑터 계약 (FR-A17)', () => {
  afterEach(() => {
    __setDeferredInstallEventForTests(null);
  });

  it('native stub은 설치 불가', async () => {
    expect(nativeInstallPrompt.isInstallable()).toBe(false);
    await expect(nativeInstallPrompt.prompt()).resolves.toBe('unavailable');
  });

  it('web deferred 이벤트가 없으면 unavailable', async () => {
    __setDeferredInstallEventForTests(null);
    expect(webInstallPrompt.isInstallable()).toBe(false);
    await expect(webInstallPrompt.prompt()).resolves.toBe('unavailable');
  });

  it('web deferred 이벤트가 있으면 accepted/dismissed를 돌려준다', async () => {
    const prompt = jest.fn().mockResolvedValue(undefined);
    __setDeferredInstallEventForTests({
      prompt,
      userChoice: Promise.resolve({ outcome: 'accepted' }),
    } as never);
    expect(webInstallPrompt.isInstallable()).toBe(true);
    await expect(webInstallPrompt.prompt()).resolves.toBe('accepted');
    expect(prompt).toHaveBeenCalled();
    expect(webInstallPrompt.isInstallable()).toBe(false);

    __setDeferredInstallEventForTests({
      prompt: jest.fn().mockResolvedValue(undefined),
      userChoice: Promise.resolve({ outcome: 'dismissed' }),
    } as never);
    await expect(webInstallPrompt.prompt()).resolves.toBe('dismissed');
  });
});
