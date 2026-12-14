import {
  isClubSwitchBypassPath,
  resolveSignedInEntryHref,
} from '../resolveSignedInEntryHref';

describe('resolveSignedInEntryHref (SCR-005a)', () => {
  it('클럽 0개면 시작 화면으로 보낸다', () => {
    expect(resolveSignedInEntryHref({ clubCount: 0, activeClubId: null })).toBe('/start');
  });

  it('클럽 1개면 홈으로 보낸다', () => {
    expect(
      resolveSignedInEntryHref({
        clubCount: 1,
        activeClubId: 'c1111111-1111-4111-8111-111111111111',
      }),
    ).toBe('/home');
  });

  it('클럽 2개 이상이면 활성 클럽이 있어도 선택 화면으로 보낸다', () => {
    expect(
      resolveSignedInEntryHref({
        clubCount: 2,
        activeClubId: 'c1111111-1111-4111-8111-111111111111',
      }),
    ).toBe('/club/switch');
  });

  it('세션 안에서 이미 골랐으면 다시 묻지 않고 홈으로 보낸다', () => {
    expect(
      resolveSignedInEntryHref({
        clubCount: 2,
        activeClubId: 'c1111111-1111-4111-8111-111111111111',
        entryChoiceDone: true,
      }),
    ).toBe('/home');
  });

  it('초대·일정·알림 딥링크는 클럽 선택을 건너뛴다', () => {
    for (const path of [
      '/invite/AB12CD',
      '/i/AB12CD',
      '/event/e1111111-1111-4111-8111-111111111111',
      '/e/e1111111-1111-4111-8111-111111111111',
      '/notifications',
      '/notifications/settings',
    ]) {
      expect(
        resolveSignedInEntryHref({
          clubCount: 2,
          activeClubId: null,
          bypassPath: path,
        }),
      ).toBe('/home');
      expect(isClubSwitchBypassPath(path)).toBe(true);
    }
  });

  it('일반 경로는 딥링크 예외가 아니다', () => {
    expect(isClubSwitchBypassPath('/home')).toBe(false);
    expect(isClubSwitchBypassPath('/club/switch')).toBe(false);
  });

  it('위험한 경로는 클럽 선택 우회로 쓰지 않는다', () => {
    expect(isClubSwitchBypassPath('//evil.example')).toBe(false);
    expect(isClubSwitchBypassPath('/\\evil')).toBe(false);
    expect(isClubSwitchBypassPath('/%2Finvite/AB12')).toBe(false);
  });
});
