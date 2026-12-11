import { parseInviteCode } from '../inviteCode';

describe('초대 링크·코드 붙여 넣기 (T-010c)', () => {
  it('6자리 코드는 그대로', () => {
    expect(parseInviteCode('  AB12cd ')).toBe('AB12cd');
  });

  it('앱 초대 링크와 웹 착지 링크에서 코드를 꺼낸다', () => {
    expect(parseInviteCode('https://app.clubuptree.app/invite/XY7Z9Q')).toBe('XY7Z9Q');
    expect(parseInviteCode('https://clubuptree.app/i/XY7Z9Q?utm=kakao')).toBe('XY7Z9Q');
    expect(parseInviteCode('초대합니다 https://app.clubuptree.app/invite/XY7Z9Q/join')).toBe('XY7Z9Q');
  });

  it('형식이 아니면 null', () => {
    expect(parseInviteCode('')).toBeNull();
    expect(parseInviteCode('ABC')).toBeNull();
    expect(parseInviteCode('https://app.clubuptree.app/invite/TOOLONG1')).toBeNull();
  });
});
