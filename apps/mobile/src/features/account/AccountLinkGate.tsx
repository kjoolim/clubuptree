import { usePathname, useRouter, type Href } from 'expo-router';
import { useEffect, useRef } from 'react';

import { useAuth } from '../../lib/auth/AuthContext';
import { fetchAccountStatus } from './api';
import { clearPendingLink, loadPendingLink } from './pendingLink';

/**
 * 로그인 직후 한 번 (FR-A34, 03 §5.1a 2단계):
 * - '이미 가입된 이메일'에서 원래 계정으로 로그인하고 돌아왔으면 새 수단을 그 계정에 연결한다.
 * - 아니면 account_status를 보고, 같은 이메일 계정이 따로 있으면 /account-link로 보낸다.
 */
export function AccountLinkGate() {
  const { ready, user, linkProvider } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const checkedFor = useRef<string | null>(null);

  useEffect(() => {
    if (!ready || !user) return;
    if (checkedFor.current === user.id) return;
    checkedFor.current = user.id;
    void (async () => {
      const pending = await loadPendingLink().catch(() => null);
      if (pending?.stage === 'link') {
        await clearPendingLink();
        try {
          await linkProvider(pending.provider);
        } catch {
          router.replace('/me' as Href);
        }
        return;
      }
      if (pending) return;
      try {
        const status = await fetchAccountStatus();
        if (status.conflict && pathname !== '/account-link') {
          router.replace('/account-link' as Href);
        }
      } catch {
        // 상태를 못 읽어도 앱 사용은 막지 않는다(1차)
      }
    })();
  }, [ready, user, linkProvider, router, pathname]);

  return null;
}
