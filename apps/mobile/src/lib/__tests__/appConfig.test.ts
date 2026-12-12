import appConfig, { envFor, firstNonEmpty } from '../../../app.config';

describe('app.config env 선택', () => {
  it('firstNonEmpty는 빈 문자열·공백·undefined를 건너뛴다', () => {
    expect(firstNonEmpty('', '  ', undefined, 'https://dev.supabase.co')).toBe(
      'https://dev.supabase.co',
    );
    expect(firstNonEmpty('', undefined)).toBe('');
  });

  it('production에서 _PRD가 빈 문자열이면 기본 변수를 쓴다', () => {
    const env = envFor('production', {
      EXPO_PUBLIC_SUPABASE_URL_PRD: '',
      EXPO_PUBLIC_SUPABASE_ANON_KEY_PRD: '',
      EXPO_PUBLIC_SUPABASE_URL: 'https://dev.supabase.co',
      EXPO_PUBLIC_SUPABASE_ANON_KEY: 'sb_publishable_dev',
      EXPO_PUBLIC_SENTRY_DSN_PRD: '',
      EXPO_PUBLIC_SENTRY_DSN: '',
    });
    expect(env.supabaseUrl).toBe('https://dev.supabase.co');
    expect(env.supabaseAnonKey).toBe('sb_publishable_dev');
    expect(env.sentryDsn).toBe('');
  });

  it('staging은 _STG 값이 있으면 그것을 쓴다', () => {
    const env = envFor('staging', {
      EXPO_PUBLIC_SUPABASE_URL_STG: 'https://stg.supabase.co',
      EXPO_PUBLIC_SUPABASE_URL: 'https://dev.supabase.co',
    });
    expect(env.supabaseUrl).toBe('https://stg.supabase.co');
  });

  it('local은 빈 문자열이면 로컬 기본값을 쓴다', () => {
    const env = envFor('local', { EXPO_PUBLIC_SUPABASE_URL: '', EXPO_PUBLIC_SITE_URL: '' });
    expect(env.supabaseUrl).toBe('http://127.0.0.1:54321');
    expect(env.siteUrl).toBe('http://localhost:8081');
    expect(env.webUrl).toBe('');
  });

  it('webUrl은 EXPO_PUBLIC_WEB_URL만 쓰고 기본 도메인을 넣지 않는다 (T-026)', () => {
    const env = envFor('production', {
      EXPO_PUBLIC_WEB_URL: 'https://web.example/',
      NEXT_PUBLIC_SITE_URL: 'https://ignored.example',
    });
    expect(env.webUrl).toBe('https://web.example/');
    expect(envFor('production', {}).webUrl).toBe('');
  });

  describe('REQUIRE_SUPABASE_ENV=1', () => {
    const saved = { ...process.env };
    afterEach(() => {
      process.env = { ...saved };
    });

    it('배포 빌드에서 Supabase URL이 비면 실패한다', () => {
      process.env = {
        ...saved,
        APP_ENV: 'production',
        REQUIRE_SUPABASE_ENV: '1',
        EXPO_PUBLIC_SUPABASE_URL: '',
        EXPO_PUBLIC_SUPABASE_URL_PRD: '',
        EXPO_PUBLIC_SUPABASE_ANON_KEY: 'k',
      };
      expect(() => appConfig({ config: {} } as never)).toThrow(/Supabase URL\/anon key is empty/);
    });

    it('값이 있으면 extra에 들어간다', () => {
      process.env = {
        ...saved,
        APP_ENV: 'production',
        REQUIRE_SUPABASE_ENV: '1',
        EXPO_PUBLIC_SUPABASE_URL: 'https://dev.supabase.co',
        EXPO_PUBLIC_SUPABASE_ANON_KEY: 'k',
      };
      const cfg = appConfig({ config: {} } as never);
      expect(cfg.extra?.supabaseUrl).toBe('https://dev.supabase.co');
    });
  });
});
