import { usePathname, useRouter, type Href } from 'expo-router';
import { useEffect } from 'react';

import { isClubSwitchBypassPath } from './resolveSignedInEntryHref';
import { useClubStore } from './clubStore';

const AUTH_PATHS = ['/login', '/onboarding', '/setup-profile', '/account-link', '/auth'];

function isAuthOrSetupPath(pathname: string): boolean {
  return AUTH_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/**
 * SCR-005a: JS 세션을 새로 열었을 때(새로고침·딥링크 제외) 클럽이 2개 이상이면
 * 홈 등 다른 경로로 바로 들어와도 클럽 선택으로 보낸다.
 * 같은 세션에서 이미 골랐거나(entryChoiceDone) 초대·일정·알림이면 묻지 않는다.
 */
export function ClubEntryGate() {
  const pathname = usePathname();
  const router = useRouter();
  const hydrated = useClubStore((s) => s.hydrated);
  const clubCount = useClubStore((s) => s.clubs.length);
  const entryChoiceDone = useClubStore((s) => s.entryChoiceDone);
  const setEntryChoiceDone = useClubStore((s) => s.setEntryChoiceDone);

  useEffect(() => {
    if (!hydrated || clubCount < 2 || entryChoiceDone) return;

    if (pathname.startsWith('/club/switch')) return;
    if (isAuthOrSetupPath(pathname)) return;

    if (isClubSwitchBypassPath(pathname)) {
      setEntryChoiceDone(true);
      return;
    }

    router.replace('/club/switch?from=entry' as Href);
  }, [
    hydrated,
    clubCount,
    entryChoiceDone,
    pathname,
    router,
    setEntryChoiceDone,
  ]);

  return null;
}
