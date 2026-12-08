import { getAppEnv, getReleaseTag } from '../env';

jest.mock('expo-constants', () => ({
  expoConfig: {
    version: '0.1.0',
    extra: {
      appEnv: 'staging',
      supabaseUrl: 'https://example.supabase.co',
      supabaseAnonKey: 'anon',
      sentryDsn: 'https://sentry.example/1',
      release: 'clubuptree@0.1.0+staging',
    },
  },
}));

describe('env', () => {
  it('환경·릴리스 태그를 extra에서 읽는다', () => {
    expect(getAppEnv()).toBe('staging');
    expect(getReleaseTag()).toBe('clubuptree@0.1.0+staging');
  });
});
