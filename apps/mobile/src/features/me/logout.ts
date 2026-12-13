import type { QueryClient } from '@tanstack/react-query';

import { pushRegistrar } from '../../lib/platform/pushRegistrar';
import { useClubStore } from '../club/clubStore';
import { unregisterPushToken } from '../notifications/api';

/** 세션이 살아 있을 때 서버 구독 행을 지우고, 그다음 브라우저 구독을 끊는다. 실패해도 로그아웃은 막지 않는다 */
export async function cleanupPushSubscription(): Promise<void> {
  try {
    const sub = await pushRegistrar.current();
    if (!sub) return;
    await unregisterPushToken(sub.endpoint).catch(() => undefined);
    await pushRegistrar.unregister();
  } catch {
    // 서비스 워커가 없거나 막힌 브라우저
  }
}

/** T-010b 로그아웃: 푸시 구독 정리 → supabase signOut → 메모리 상태 비우기. 화면 이동은 호출한 쪽이 한다 */
export async function logout(deps: {
  signOut: () => Promise<void>;
  queryClient?: Pick<QueryClient, 'clear'>;
}): Promise<void> {
  await cleanupPushSubscription();
  await deps.signOut();
  // 기기에 저장한 마지막 클럽(userId 키)은 남긴다 — 다시 로그인하면 T-015a가 복원한다
  useClubStore.setState({
    activeClubId: null,
    clubs: [],
    hydrated: true,
    entryChoiceDone: false,
  });
  deps.queryClient?.clear();
}
