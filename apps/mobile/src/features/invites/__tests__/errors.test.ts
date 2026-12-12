import { inviteBlockReason, parseInviteBlockReason, rpcErrorCode } from '../errors';

describe('invite errors (T-013)', () => {
  it('rpcErrorCode는 대문자 코드만 추출한다', () => {
    expect(rpcErrorCode(new Error('INVITE_INVALID'))).toBe('INVITE_INVALID');
    expect(rpcErrorCode(new Error('something failed'))).toBeNull();
  });

  it('inviteBlockReason은 만료와 재가입 불가를 구분한다', () => {
    expect(inviteBlockReason(new Error('INVITE_INVALID'))).toBe('invalid');
    expect(inviteBlockReason(new Error('REJOIN_BLOCKED'))).toBe('blocked');
    expect(inviteBlockReason(new Error('OTHER'))).toBeNull();
  });

  it('parseInviteBlockReason은 기본값을 invalid로 둔다', () => {
    expect(parseInviteBlockReason('blocked')).toBe('blocked');
    expect(parseInviteBlockReason('invalid')).toBe('invalid');
    expect(parseInviteBlockReason(undefined)).toBe('invalid');
  });
});
