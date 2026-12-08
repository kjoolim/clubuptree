import { useMemberName } from '../useMemberName';

jest.mock('../clubStore', () => ({
  useClubStore: () => ({
    activeClubId: 'c1',
    clubs: [{ id: 'c1', name: '굿샷', sport: 'golf', role: 'member', level: 1 }],
  }),
}));

describe('TC-APP-NAME-01 useMemberName', () => {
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
});
