import { useCallback, useEffect, useRef, useState } from 'react';

import { registerServiceWorker } from './registerServiceWorker.web';
import {
  applyWaitingUpdate,
  attachWaitingListener,
  type WaitingWorker,
} from './swUpdate';

type Options = {
  /** false면 배너만 숨기고 waiting은 유지 (경기 입력 중). */
  enabled?: boolean;
};

/**
 * SW 업데이트 감지 (NFR-13, TC-WEB-04).
 * 사용자가 확인하기 전에는 reload하지 않는다.
 */
export function useAppUpdate(options: Options = {}): {
  updateAvailable: boolean;
  applyUpdate: () => void;
} {
  const enabled = options.enabled !== false;
  const [waiting, setWaiting] = useState<WaitingWorker | null>(null);
  const waitingRef = useRef<WaitingWorker | null>(null);

  useEffect(() => {
    let cancelled = false;
    let detach: (() => void) | undefined;

    void (async () => {
      const registration = await registerServiceWorker();
      if (cancelled || !registration) return;

      detach = attachWaitingListener(registration, (worker) => {
        if (cancelled) return;
        waitingRef.current = worker;
        setWaiting(worker);
      });

      // 주기적 확인(탭이 오래 열려 있을 때). 실패해도 UX에 영향 없음.
      void registration.update?.().catch(() => undefined);
    })();

    return () => {
      cancelled = true;
      detach?.();
    };
  }, []);

  const applyUpdate = useCallback(() => {
    const worker = waitingRef.current;
    if (!worker || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
      return;
    }
    applyWaitingUpdate({
      worker,
      container: navigator.serviceWorker,
      reload: () => {
        window.location.reload();
      },
    });
  }, []);

  return {
    updateAvailable: enabled && waiting != null,
    applyUpdate,
  };
}
