import { clearReturnTo, consumeReturnTo, peekReturnTo, rememberReturnTo } from '../redirect';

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
    expect(consumeReturnTo('/')).toBe('/invite/ABC123');
    expect(consumeReturnTo('/')).toBe('/');
  });

  it('로그인·온보딩 경로는 저장하지 않는다', () => {
    rememberReturnTo('/login');
    expect(consumeReturnTo('/')).toBe('/');
  });

  it('intent=join 복귀 경로(/login?intent=join)는 저장한다 (T-080a)', () => {
    rememberReturnTo('/login?intent=join');
    expect(peekReturnTo()).toBe('/login?intent=join');
    expect(consumeReturnTo('/')).toBe('/login?intent=join');
  });

  it('peek는 지우지 않고 clear만 지운다', () => {
    rememberReturnTo('/club/new');
    expect(peekReturnTo()).toBe('/club/new');
    expect(peekReturnTo()).toBe('/club/new');
    clearReturnTo();
    expect(peekReturnTo()).toBeNull();
  });

  it('위험한 returnTo는 저장하지 않고 peek도 무시한다', () => {
    rememberReturnTo('//evil.example');
    expect(peekReturnTo()).toBeNull();
    expect(consumeReturnTo('/home')).toBe('/home');

    rememberReturnTo('/\\evil');
    expect(peekReturnTo()).toBeNull();

    rememberReturnTo('/%2Fevil');
    expect(peekReturnTo()).toBeNull();

    rememberReturnTo('/club/new');
    store.set('clubuptree:auth:returnTo', '//evil.example');
    expect(peekReturnTo()).toBeNull();
  });
});
