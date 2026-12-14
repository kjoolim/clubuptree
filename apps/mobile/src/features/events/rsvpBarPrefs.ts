import { z } from 'zod';

import { keyValueStore } from '../../lib/platform/keyValueStore';

/** 일정 상세 참석 응답 바 접기·숨기기 (기기 로컬, displayPrefs와 같은 keyValueStore) */
const KEY = 'clubuptree:rsvpBarPrefs';

const schema = z.object({
  /** 하단 응답 바를 숨김 — 본문 '참석 여부' 카드에서만 수정 */
  hidden: z.boolean().catch(false),
});

export type RsvpBarPrefs = z.infer<typeof schema>;

export const DEFAULT_RSVP_BAR_PREFS: RsvpBarPrefs = { hidden: false };

export async function loadRsvpBarPrefs(): Promise<RsvpBarPrefs> {
  try {
    const raw = await keyValueStore.getItem(KEY);
    if (!raw) return DEFAULT_RSVP_BAR_PREFS;
    return schema.parse(JSON.parse(raw));
  } catch {
    return DEFAULT_RSVP_BAR_PREFS;
  }
}

export async function saveRsvpBarPrefs(prefs: RsvpBarPrefs): Promise<void> {
  await keyValueStore.setItem(KEY, JSON.stringify(prefs));
}
