import { usePathname, useRouter, type Href } from 'expo-router';
import { useEffect } from 'react';

import { isClubSwitchBypassPath } from './resolveSignedInEntryHref';
import { useClubStore } from './clubStore';

/**
 * 앱 본체(홈·하단 탭)로 들어왔을 때만 클럽 선택을 강제한다.
 * /club/new·설정·초대 등 의도된 경로는 가로채지 않는다 (SCR-005a).
 */
export function shouldForceClubSwitch(pathname: string): boolean {
  const p = pathname.replace(/\/$/, '') || '/';
  if (p === '/' || p === '/home') return true;
  if (p === '/record' || p === '/rank' || p === '/club' || p === '/me') return true;
  if (p.startsWith('/(tabs)')) return true;
  return false;
}

/**
 * SCR-005a: JS 세션을 새로 열었을 때 클럽이 2개 이상이면 홈/탭으로 바로 들어온 경우
 * 클럽 선택으로 보낸다. 같은 세션에서 이미 골랐거나 딥링크면 묻지 않는다.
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

    if (isClubSwitchBypassPath(pathname)) {
      setEntryChoiceDone(true);
      return;
    }

    if (!shouldForceClubSwitch(pathname)) return;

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
