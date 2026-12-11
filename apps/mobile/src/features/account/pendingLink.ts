import { z } from 'zod';

import { keyValueStore } from '../../lib/platform/keyValueStore';

const KEY = 'clubuptree:accountLink';
const TTL_MS = 30 * 60 * 1000;

/**
 * '이미 가입된 이메일'(SCR-012b) 진행 상태. 기존 수단으로 로그인하러 다른 페이지(카카오·Google)를
 * 다녀와도 이어지도록 저장한다. stage 'link'면 로그인 직후 provider를 그 계정에 연결한다.
 */
const pendingLinkSchema = z.object({
  provider: z.enum(['kakao', 'google']),
  email: z.string().nullable(),
  providers: z.array(z.string()),
  stage: z.enum(['confirm', 'link']),
  createdAt: z.number(),
});

export type PendingLink = z.infer<typeof pendingLinkSchema>;

export async function savePendingLink(
  value: Omit<PendingLink, 'createdAt'>,
  now: number = Date.now(),
): Promise<void> {
  await keyValueStore.setItem(KEY, JSON.stringify({ ...value, createdAt: now }));
}

export async function loadPendingLink(now: number = Date.now()): Promise<PendingLink | null> {
  const raw = await keyValueStore.getItem(KEY);
  if (!raw) return null;
  try {
    const parsed = pendingLinkSchema.safeParse(JSON.parse(raw));
    if (parsed.success && now - parsed.data.createdAt <= TTL_MS) return parsed.data;
  } catch {
    // 손상된 값은 버린다
  }
  await keyValueStore.removeItem(KEY);
  return null;
}

export async function clearPendingLink(): Promise<void> {
  await keyValueStore.removeItem(KEY);
}
