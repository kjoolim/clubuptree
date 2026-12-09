import { getVapidPublicKey, isVapidPublicKeyConfigured } from '../vapidPublicKey';

describe('vapidPublicKey', () => {
  const original = process.env.EXPO_PUBLIC_VAPID_PUBLIC_KEY;

  afterEach(() => {
    if (original === undefined) {
      delete process.env.EXPO_PUBLIC_VAPID_PUBLIC_KEY;
    } else {
      process.env.EXPO_PUBLIC_VAPID_PUBLIC_KEY = original;
    }
    jest.restoreAllMocks();
  });

  it('empty key → not configured, getVapidPublicKey warns and returns null', () => {
    process.env.EXPO_PUBLIC_VAPID_PUBLIC_KEY = '';
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    expect(isVapidPublicKeyConfigured()).toBe(false);
    expect(getVapidPublicKey()).toBeNull();
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('EXPO_PUBLIC_VAPID_PUBLIC_KEY is empty'),
    );
  });

  it('whitespace-only key → treated as empty', () => {
    process.env.EXPO_PUBLIC_VAPID_PUBLIC_KEY = '   ';
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    expect(isVapidPublicKeyConfigured()).toBe(false);
    expect(getVapidPublicKey()).toBeNull();
  });

  it('configured key → returned without warn', () => {
    process.env.EXPO_PUBLIC_VAPID_PUBLIC_KEY =
      'BENusN9iwL5JQzjoQI7--f0fB1ldAOvprId7-VlGrv9_LfbM8XBg_euhR4tA1uN_ONICsy54fUpcpkf_3U0P7og';
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    expect(isVapidPublicKeyConfigured()).toBe(true);
    expect(getVapidPublicKey()?.startsWith('BENus')).toBe(true);
    expect(warn).not.toHaveBeenCalled();
  });
});
