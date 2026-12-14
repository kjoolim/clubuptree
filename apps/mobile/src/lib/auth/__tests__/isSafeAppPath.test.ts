import { isSafeAppPath, SAFE_APP_PATH_MAX_LENGTH } from '../isSafeAppPath';

describe('isSafeAppPath', () => {
  it('정상 앱 내부 경로를 허용한다', () => {
    expect(isSafeAppPath('/')).toBe(true);
    expect(isSafeAppPath('/club/new')).toBe(true);
    expect(isSafeAppPath('/events/1?x=1')).toBe(true);
    expect(isSafeAppPath('/login?intent=join')).toBe(true);
    expect(isSafeAppPath('/invite/ABC123#section')).toBe(true);
  });

  it('프로토콜 상대·백슬래시·절대 URL·스킴을 거부한다', () => {
    expect(isSafeAppPath('//evil.example')).toBe(false);
    expect(isSafeAppPath('/\\evil')).toBe(false);
    expect(isSafeAppPath('https://evil')).toBe(false);
    expect(isSafeAppPath('http://evil.example/path')).toBe(false);
    expect(isSafeAppPath('javascript:alert(1)')).toBe(false);
    expect(isSafeAppPath('/javascript:alert(1)')).toBe(false);
  });

  it('빈 값·비문자·너무 긴 문자열·제어문자를 거부한다', () => {
    expect(isSafeAppPath('')).toBe(false);
    expect(isSafeAppPath(null)).toBe(false);
    expect(isSafeAppPath(undefined)).toBe(false);
    expect(isSafeAppPath(1)).toBe(false);
    expect(isSafeAppPath(`/${'a'.repeat(SAFE_APP_PATH_MAX_LENGTH)}`)).toBe(false);
    expect(isSafeAppPath('/ok\n/evil')).toBe(false);
    expect(isSafeAppPath('/ok\t/evil')).toBe(false);
    expect(isSafeAppPath('/ok\r/evil')).toBe(false);
  });

  it('URL 인코딩된 우회를 디코딩 후 거부한다', () => {
    expect(isSafeAppPath('/%2Fevil')).toBe(false);
    expect(isSafeAppPath('/%2fevil')).toBe(false);
    expect(isSafeAppPath('/%5Cevil')).toBe(false);
    expect(isSafeAppPath('/%5cevil')).toBe(false);
    expect(isSafeAppPath('/%252Fevil')).toBe(false);
    expect(isSafeAppPath('/%2F%2Fevil.example')).toBe(false);
  });

  it('잘못된 percent-encoding은 거부한다', () => {
    expect(isSafeAppPath('/%zz')).toBe(false);
    expect(isSafeAppPath('/%2')).toBe(false);
  });
});
