import { resolveSignedInEntryHref } from '../resolveSignedInEntryHref';

describe('resolveSignedInEntryHref', () => {
  it('활성 클럽이 있으면 클럽 홈으로 보낸다', () => {
    expect(
      resolveSignedInEntryHref({
        clubCount: 2,
        activeClubId: 'c1111111-1111-4111-8111-111111111111',
      }),
    ).toBe('/home');
  });

  it('클럽은 있는데 활성 클럽이 없으면 전환 화면으로 보낸다', () => {
    expect(resolveSignedInEntryHref({ clubCount: 2, activeClubId: null })).toBe('/club/switch');
  });

  it('클럽이 없으면 시작 화면으로 보낸다', () => {
    expect(resolveSignedInEntryHref({ clubCount: 0, activeClubId: null })).toBe('/start');
  });
});
