import { usePathname, useRouter, type Href } from 'expo-router';
import { useEffect, useRef } from 'react';

import { useAuth } from '../../lib/auth/AuthContext';
import { fetchAccountDeletionStatus } from './api';

/**
 * 로그인 직후 삭제 유예 중이면 삭제 취소 화면으로 보낸다 (T-090).
 * 일반 앱 사용은 막고, 취소 화면만 연다.
 */
export function AccountDeletionGate() {
  const { ready, user } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const checkedFor = useRef<string | null>(null);

  useEffect(() => {
    if (!ready) return;
    if (!user) {
      checkedFor.current = null;
      return;
    }
    if (checkedFor.current === user.id) return;
    checkedFor.current = user.id;
    void (async () => {
      try {
        const status = await fetchAccountDeletionStatus();
        if (status.status === 'pending' && pathname !== '/settings/account/cancel') {
          router.replace('/settings/account/cancel' as Href);
        }
      } catch {
        // 상태 조회 실패 시 막지 않음
      }
    })();
  }, [ready, user, router, pathname]);

  return null;
}
