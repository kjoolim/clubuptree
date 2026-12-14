import { activeTabFromPath, shouldShowStackBottomNav } from '../activeTabFromPath';

describe('스택 상세 하단 탭 경로 (CLU-163)', () => {
  it('탭 루트와 인증·클럽 전환에서는 공통 BottomNav를 숨긴다', () => {
    for (const path of ['/', '/home', '/record', '/rank', '/club', '/club/new', '/club/switch']) {
      expect(shouldShowStackBottomNav(path)).toBe(false);
    }
  });

  it('일정·클럽 하위 상세에서는 공통 BottomNav를 보인다', () => {
    for (const path of [
      '/event/e1',
      '/event/e1/teams',
      '/events',
      '/club/settings',
      '/club/members',
      '/rules',
      '/bylaws',
      '/dues',
      '/me',
      '/rank/how-it-works',
    ]) {
      expect(shouldShowStackBottomNav(path)).toBe(true);
    }
  });

  it('일정 상세는 홈 탭, 클럽 메뉴·일정 목록은 클럽 탭으로 하이라이트한다', () => {
    expect(activeTabFromPath('/event/e1')).toBe('home');
    expect(activeTabFromPath('/events')).toBe('club');
    expect(activeTabFromPath('/club/settings')).toBe('club');
    expect(activeTabFromPath('/rules')).toBe('club');
    expect(activeTabFromPath('/rank/seasons')).toBe('rank');
    expect(activeTabFromPath('/match/m1')).toBe('record');
  });
});
