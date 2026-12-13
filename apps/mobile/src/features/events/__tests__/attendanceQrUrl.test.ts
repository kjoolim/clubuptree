import { attendanceQrUrl, extractAttendanceToken } from '../attendanceQrUrl';

jest.mock('../../../lib/env', () => ({
  getSiteUrl: () => 'https://app.example',
  getWebSiteUrl: () => 'https://og.example',
}));

describe('attendanceQrUrl (FR-A09)', () => {
  it('토큰을 앱 /a/{token} URL로 감싼다', () => {
    expect(attendanceQrUrl('evt.123.sig')).toBe('https://app.example/a/evt.123.sig');
  });

  it('이미 URL이면 유지한다', () => {
    const url = 'https://app.example/a/evt.123.sig';
    expect(attendanceQrUrl(url)).toBe(url);
  });

  it('빈 문자열은 그대로 둔다', () => {
    expect(attendanceQrUrl('  ')).toBe('');
  });
});

describe('extractAttendanceToken', () => {
  it('절대 URL에서 토큰을 꺼낸다', () => {
    expect(extractAttendanceToken('https://app.example/a/evt.99.sig')).toBe('evt.99.sig');
  });

  it('상대 경로 /a/{token}도 허용한다', () => {
    expect(extractAttendanceToken('/a/evt.99.sig')).toBe('evt.99.sig');
  });

  it('구 토큰 문자열은 그대로 반환한다', () => {
    expect(extractAttendanceToken('evt.99.sig')).toBe('evt.99.sig');
  });

  it('인코딩된 토큰을 디코딩한다', () => {
    expect(extractAttendanceToken('https://app.example/a/a%2Fb')).toBe('a/b');
  });
});
