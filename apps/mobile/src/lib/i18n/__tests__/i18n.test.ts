import { getLocale, i18n, setLocale, t } from '../index';

describe('i18n', () => {
  it('ko/en 공통 네임스페이스 키를 제공한다', async () => {
    await setLocale('ko');
    expect(t('tabs.home')).toBe('홈');
    expect(getLocale()).toBe('ko');

    await setLocale('en');
    expect(t('tabs.home')).toBe('Home');
    expect(i18n.exists('tabs.home')).toBe(true);
  });
});
