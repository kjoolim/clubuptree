import { getAppEnv, getReleaseTag, getSiteUrl } from '../env';

jest.mock('expo-constants', () => ({
  expoConfig: {
    version: '0.1.0',
    extra: {
      appEnv: 'staging',
      supabaseUrl: 'https://example.supabase.co',
      supabaseAnonKey: 'anon',
      sentryDsn: 'https://sentry.example/1',
      siteUrl: 'https://clubuptree.vercel.app',
      release: 'clubuptree@0.1.0+staging',
    },
  },
}));

describe('env', () => {
  const prevSite = process.env.EXPO_PUBLIC_SITE_URL;

  afterEach(() => {
    if (prevSite === undefined) delete process.env.EXPO_PUBLIC_SITE_URL;
    else process.env.EXPO_PUBLIC_SITE_URL = prevSite;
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
});
