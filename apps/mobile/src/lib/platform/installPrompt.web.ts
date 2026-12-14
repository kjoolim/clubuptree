import type { InstallPrompt, InstallPromptResult } from './types';

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

let deferred: BeforeInstallPromptEvent | null = null;
let listening = false;

function ensureListener(): void {
  if (listening || typeof window === 'undefined') return;
  listening = true;
  window.addEventListener('beforeinstallprompt', ((e: Event) => {
    e.preventDefault();
    deferred = e as BeforeInstallPromptEvent;
  }) as EventListener);
  window.addEventListener('appinstalled', () => {
    deferred = null;
  });
}

/**
 * Android Chrome `beforeinstallprompt` 어댑터 (FR-A17, 03 §15.2 InstallPrompt).
 * prompt()는 사용자 탭에서만 호출한다.
 */
export const installPrompt: InstallPrompt = {
  isInstallable() {
    ensureListener();
    return deferred != null;
  },

  async prompt(): Promise<InstallPromptResult> {
    ensureListener();
    if (!deferred) return 'unavailable';
    const event = deferred;
    deferred = null;
    await event.prompt();
    const { outcome } = await event.userChoice;
    return outcome === 'accepted' ? 'accepted' : 'dismissed';
  },
};

/** 테스트·Gate에서 deferred 이벤트를 심을 때 */
export function __setDeferredInstallEventForTests(
  event: BeforeInstallPromptEvent | null,
): void {
  deferred = event;
  listening = true;
}
