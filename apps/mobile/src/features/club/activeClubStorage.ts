import { z } from 'zod';

import { keyValueStore } from '../../lib/platform/keyValueStore';

/** 사용자별 마지막 활성 클럽 (T-015a). 로그아웃해도 같은 계정이면 복원한다 */
function storageKey(userId: string): string {
  return `clubuptree:activeClubId:${userId}`;
}

const idSchema = z.string().min(1);

export async function loadActiveClubId(userId: string): Promise<string | null> {
  try {
    const raw = await keyValueStore.getItem(storageKey(userId));
    if (!raw) return null;
    return idSchema.parse(raw);
  } catch {
    return null;
  }
}

export async function saveActiveClubId(userId: string, clubId: string): Promise<void> {
  await keyValueStore.setItem(storageKey(userId), idSchema.parse(clubId));
}

export async function clearActiveClubId(userId: string): Promise<void> {
  await keyValueStore.removeItem(storageKey(userId));
}
