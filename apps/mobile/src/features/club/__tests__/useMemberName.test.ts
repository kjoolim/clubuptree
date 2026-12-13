import '../../../lib/i18n';
import { setLocale } from '../../../lib/i18n';
import { useMemberName } from '../useMemberName';

jest.mock('../clubStore', () => ({
  useClubStore: () => ({
    activeClubId: 'c1',
    clubs: [{ id: 'c1', name: '굿샷', sport: 'golf', role: 'member', level: 1 }],
  }),
}));

describe('TC-APP-NAME-01 useMemberName', () => {
  beforeEach(async () => {
    await setLocale('ko');
  });

  it('display_name이 있으면 우선한다', () => {
    expect(
      useMemberName({ userId: 'u1', displayName: '민수(A동)', nickname: '카카오닉' }),
    ).toBe('민수(A동)');
  });

  it('없으면 nickname을 쓴다', () => {
    expect(useMemberName({ userId: 'u1', displayName: null, nickname: '카카오닉' })).toBe(
      '카카오닉',
    );
  });

  it('deletedAt이면 탈퇴한 회원으로 보여 준다', () => {
    expect(
      useMemberName({
        userId: 'u1',
        displayName: '민수',
        nickname: '카카오닉',
        deletedAt: '2026-06-01T00:00:00Z',
      }),
    ).toBe('탈퇴한 회원');
  });

  it('닉네임이 탈퇴한 회원이면 표시도 같다', () => {
    expect(
      useMemberName({ userId: 'u1', displayName: null, nickname: '탈퇴한 회원' }),
    ).toBe('탈퇴한 회원');
  });
});
