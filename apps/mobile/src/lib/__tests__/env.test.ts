import { getAppEnv, getReleaseTag, getSiteUrl, getWebSiteUrl } from '../env';

jest.mock('expo-constants', () => ({
  expoConfig: {
    version: '0.1.0',
    extra: {
      appEnv: 'staging',
      supabaseUrl: 'https://example.supabase.co',
      supabaseAnonKey: 'anon',
      sentryDsn: 'https://sentry.example/1',
      siteUrl: 'https://clubuptree.vercel.app',
      webUrl: 'https://site.example.test',
      release: 'clubuptree@0.1.0+staging',
    },
  },
}));

describe('env', () => {
  const prevSite = process.env.EXPO_PUBLIC_SITE_URL;
  const prevWeb = process.env.EXPO_PUBLIC_WEB_URL;
  const prevNextSite = process.env.NEXT_PUBLIC_SITE_URL;

  afterEach(() => {
    if (prevSite === undefined) delete process.env.EXPO_PUBLIC_SITE_URL;
    else process.env.EXPO_PUBLIC_SITE_URL = prevSite;
    if (prevWeb === undefined) delete process.env.EXPO_PUBLIC_WEB_URL;
    else process.env.EXPO_PUBLIC_WEB_URL = prevWeb;
    if (prevNextSite === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
    else process.env.NEXT_PUBLIC_SITE_URL = prevNextSite;
  });

  it('환경·릴리스 태그를 extra에서 읽는다', () => {
    expect(getAppEnv()).toBe('staging');
    expect(getReleaseTag()).toBe('clubuptree@0.1.0+staging');
  });

  it('EXPO_PUBLIC_SITE_URL을 우선하고 trailing slash를 제거한다', () => {
    process.env.EXPO_PUBLIC_SITE_URL = 'https://preview.example/';
    expect(getSiteUrl()).toBe('https://preview.example');
  });

  it('SITE_URL이 없으면 extra.siteUrl을 쓴다', () => {
    delete process.env.EXPO_PUBLIC_SITE_URL;
    delete process.env.EXPO_PUBLIC_APP_ORIGIN;
    expect(getSiteUrl()).toBe('https://clubuptree.vercel.app');
  });

  it('EXPO_PUBLIC_WEB_URL을 우선하고 trailing slash를 제거한다 (T-026)', () => {
    process.env.EXPO_PUBLIC_WEB_URL = 'https://preview-web.example/';
    expect(getWebSiteUrl()).toBe('https://preview-web.example');
  });

  it('WEB_URL이 없으면 extra.webUrl을 쓰고, 둘 다 없으면 null (미소유 도메인 기본값 없음)', () => {
    delete process.env.EXPO_PUBLIC_WEB_URL;
    expect(getWebSiteUrl()).toBe('https://site.example.test'); // extra.webUrl mock
  });

  it('WEB_URL·extra.webUrl이 모두 없으면 null', () => {
    delete process.env.EXPO_PUBLIC_WEB_URL;
    const Constants = jest.requireMock('expo-constants') as {
      expoConfig: { extra: { webUrl?: string } };
    };
    const prev = Constants.expoConfig.extra.webUrl;
    delete Constants.expoConfig.extra.webUrl;
    expect(getWebSiteUrl()).toBeNull();
    Constants.expoConfig.extra.webUrl = prev;
  });
});
