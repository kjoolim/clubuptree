/**
 * SCR-508 노출 상태 저장 (FR-A17). KeyValueStore — 웹 IndexedDB / 네이티브 MMKV.
 */
import {
  EMPTY_INSTALL_PROMPT_STATE,
  markFirstRsvp,
  type InstallPromptState,
} from '@clubuptree/core';

import { keyValueStore } from '../../lib/platform/keyValueStore';

const KEY = 'clubuptree:installPrompt';

function parseState(raw: string | null): InstallPromptState {
  if (!raw) return { ...EMPTY_INSTALL_PROMPT_STATE };
  try {
    const parsed = JSON.parse(raw) as Partial<InstallPromptState>;
    return {
      firstRsvpAt: typeof parsed.firstRsvpAt === 'number' ? parsed.firstRsvpAt : null,
      lastShownAt: typeof parsed.lastShownAt === 'number' ? parsed.lastShownAt : null,
      hideUntil: typeof parsed.hideUntil === 'number' ? parsed.hideUntil : null,
    };
  } catch {
    return { ...EMPTY_INSTALL_PROMPT_STATE };
  }
}

export async function loadInstallPromptState(): Promise<InstallPromptState> {
  return parseState(await keyValueStore.getItem(KEY));
}

export async function saveInstallPromptState(state: InstallPromptState): Promise<void> {
  await keyValueStore.setItem(KEY, JSON.stringify(state));
}

type Listener = () => void;
const listeners = new Set<Listener>();

/** Gate가 참석 응답 직후 다시 읽도록 알림 */
export function subscribeInstallPromptChange(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function emit(): void {
  for (const listener of listeners) listener();
}

/** 첫 참석 응답 성공 시 호출 (EventDetailScreen). */
export async function noteFirstRsvpCompleted(now = Date.now()): Promise<InstallPromptState> {
  const prev = await loadInstallPromptState();
  const next = markFirstRsvp(prev, now);
  if (next !== prev) {
    await saveInstallPromptState(next);
  }
  emit();
  return next;
}
