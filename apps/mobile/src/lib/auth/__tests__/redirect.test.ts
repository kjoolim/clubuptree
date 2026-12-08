import { consumeReturnTo, rememberReturnTo } from '../redirect';

describe('TC-APP-AUTH-03 returnTo', () => {
  const store = new Map<string, string>();

  beforeEach(() => {
    store.clear();
    Object.defineProperty(globalThis, 'sessionStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
        removeItem: (k: string) => {
          store.delete(k);
        },
      },
    });
  });

  it('로그인 후 복귀 경로를 저장하고 한 번만 꺼낸다', () => {
    rememberReturnTo('/invite/ABC123');
    expect(consumeReturnTo('/start')).toBe('/invite/ABC123');
    expect(consumeReturnTo('/start')).toBe('/start');
  });

  it('로그인·온보딩 경로는 저장하지 않는다', () => {
    rememberReturnTo('/login');
    expect(consumeReturnTo('/start')).toBe('/start');
  });
});
