/**
 * SCR-508 Gate — 첫 참석 응답 이후 노출 빈도에 따라 InstallPromptSheet를 띄운다.
 * AppUpdateBanner와 겹치지 않음 (shouldShowInstallPrompt.updateBannerVisible).
 */
import {
  installPromptKind,
  markInstallPromptDismissed,
  markInstallPromptShown,
  shouldShowInstallPrompt,
  type InstallPromptKind,
  type InstallPromptState,
} from '@clubuptree/core';
import { useCallback, useEffect, useRef, useState } from 'react';

import { getBrowserContext } from '../../lib/platform/browserEnv';
import { installPrompt } from '../../lib/platform/installPrompt';
import { pushRegistrar } from '../../lib/platform/pushRegistrar';
import { useAppUpdate } from '../../lib/pwa/useAppUpdate';
import { InstallPromptSheet } from './InstallPromptSheet';
import {
  loadInstallPromptState,
  saveInstallPromptState,
  subscribeInstallPromptChange,
} from './installPromptStorage';

export function InstallPromptGate() {
  const { updateAvailable } = useAppUpdate();
  const [state, setState] = useState<InstallPromptState | null>(null);
  const [kind, setKind] = useState<InstallPromptKind>('none');
  const [open, setOpen] = useState(false);
  const openRef = useRef(false);

  const refresh = useCallback(async () => {
    const stored = await loadInstallPromptState();
    const ctx = getBrowserContext();
    let pushSubscribed = false;
    try {
      pushSubscribed = (await pushRegistrar.current()) != null;
    } catch {
      pushSubscribed = false;
    }
    const nextKind = installPromptKind({
      ...ctx,
      androidInstallable: installPrompt.isInstallable(),
      pushSubscribed,
    });
    setKind(nextKind);
    setState(stored);

    // 새 버전 배너와 동시에 띄우지 않음 (#175)
    if (updateAvailable) {
      openRef.current = false;
      setOpen(false);
      return;
    }

    const now = Date.now();
    const show = shouldShowInstallPrompt({
      now,
      state: stored,
      kind: nextKind,
      updateBannerVisible: false,
    });

    if (openRef.current) return;

    if (show) {
      const marked = markInstallPromptShown(stored, now);
      await saveInstallPromptState(marked);
      setState(marked);
      openRef.current = true;
      setOpen(true);
    }
  }, [updateAvailable]);

  useEffect(() => {
    void refresh();
    return subscribeInstallPromptChange(() => {
      void refresh();
    });
  }, [refresh]);

  // beforeinstallprompt는 늦게 올 수 있어 몇 번만 다시 본다
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let tries = 0;
    const id = window.setInterval(() => {
      tries += 1;
      if (installPrompt.isInstallable() && !openRef.current) {
        void refresh();
        window.clearInterval(id);
        return;
      }
      if (tries >= 10) window.clearInterval(id);
    }, 1500);
    return () => window.clearInterval(id);
  }, [refresh]);

  async function dismiss() {
    const base = state ?? (await loadInstallPromptState());
    const next = markInstallPromptDismissed(base, Date.now());
    await saveInstallPromptState(next);
    setState(next);
    openRef.current = false;
    setOpen(false);
  }

  async function primaryDone() {
    openRef.current = false;
    setOpen(false);
    await refresh();
  }

  if (!open || kind === 'none') return null;

  return (
    <InstallPromptSheet
      visible={open}
      kind={kind}
      onDismiss={() => void dismiss()}
      onPrimaryDone={() => void primaryDone()}
    />
  );
}
