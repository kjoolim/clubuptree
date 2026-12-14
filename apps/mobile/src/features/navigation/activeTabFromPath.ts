/** 하단 탭 4키 (UX-01, SCR-101·201·301·401) */
export type TabKey = 'home' | 'record' | 'rank' | 'club';

const TAB_HREFS: Record<TabKey, string> = {
  home: '/home',
  record: '/record',
  rank: '/rank',
  club: '/club',
};

export function tabHref(key: TabKey): string {
  return TAB_HREFS[key];
}

/**
 * 스택 상세에서도 하단 탭을 그릴 경로 (이벤트·클럽 하위).
 * 탭 루트·인증·입력 전용 화면은 제외한다.
 */
export function shouldShowStackBottomNav(pathname: string): boolean {
  const path = pathname.split('?')[0] ?? pathname;
  if (
    path === '/' ||
    path === '/home' ||
    path === '/record' ||
    path === '/rank' ||
    path === '/club'
  ) {
    return false;
  }

  // 클럽 진입·전환은 탭 밖 흐름
  if (path === '/club/new' || path === '/club/switch') return false;

  // 이벤트·클럽 메뉴에서 열린 하위 (SCR-102·402 등)
  if (path === '/event' || path.startsWith('/event/')) return true;
  if (path === '/events' || path.startsWith('/events/')) return true;
  if (path.startsWith('/club/')) return true;
  if (path === '/rules' || path.startsWith('/rules/')) return true;
  if (path === '/bylaws' || path.startsWith('/bylaws/')) return true;
  if (path === '/dues' || path.startsWith('/dues/')) return true;
  if (path === '/albums' || path.startsWith('/albums/')) return true;
  if (path === '/album' || path.startsWith('/album/')) return true;
  if (path === '/notices' || path.startsWith('/notices/')) return true;
  if (path === '/notice' || path.startsWith('/notice/')) return true;
  if (path === '/me' || path.startsWith('/me/')) return true;
  if (path === '/notifications' || path.startsWith('/notifications/')) return true;
  if (path === '/storage' || path.startsWith('/storage/')) return true;
  if (path === '/golf' || path.startsWith('/golf/')) return true;
  if (path === '/awards' || path.startsWith('/awards/')) return true;
  if (path === '/sponsorships' || path.startsWith('/sponsorships/')) return true;
  if (path.startsWith('/rank/')) return true;
  if (path === '/tournament' || path.startsWith('/tournament/')) return true;
  if (path.startsWith('/media/')) return true;
  return false;
}

/** 경로가 어느 탭 맥락인지 (하이라이트용) */
export function activeTabFromPath(pathname: string): TabKey {
  const path = pathname.split('?')[0] ?? pathname;

  if (path === '/record' || path.startsWith('/match') || path.startsWith('/session')) {
    return 'record';
  }
  if (path === '/rank' || path.startsWith('/rank/')) {
    return 'rank';
  }
  if (
    path === '/club' ||
    path.startsWith('/club/') ||
    path === '/events' ||
    path.startsWith('/events/') ||
    path.startsWith('/rules') ||
    path.startsWith('/bylaws') ||
    path.startsWith('/dues') ||
    path.startsWith('/albums') ||
    path.startsWith('/album') ||
    path.startsWith('/notices') ||
    path.startsWith('/notice') ||
    path.startsWith('/storage') ||
    path.startsWith('/golf') ||
    path.startsWith('/awards') ||
    path.startsWith('/sponsorships') ||
    path.startsWith('/roster') ||
    path === '/event/new' ||
    path.startsWith('/event/new/')
  ) {
    return 'club';
  }
  // 일정 상세·홈에서 연 하위는 홈 탭 (SCR-102는 홈 탭 IA)
  if (path.startsWith('/event/')) {
    return 'home';
  }
  return 'home';
}
