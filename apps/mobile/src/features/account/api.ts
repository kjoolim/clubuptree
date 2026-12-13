import type { UserIdentity } from '@supabase/supabase-js';
import { z } from 'zod';

import { getOAuthRedirectTo } from '../../lib/auth/redirect';
import { getSupabase } from '../../lib/supabase/client';

/** account_status RPC (FR-A34, 05_API §2.0). conflict에는 상대 계정의 수단 이름만 온다 */
export const accountStatusSchema = z.object({
  email: z.string().nullable(),
  email_verified: z.boolean(),
  providers: z.array(z.string()),
  needs_email: z.boolean(),
  conflict: z.object({ providers: z.array(z.string()) }).nullable(),
});

export type AccountStatus = z.infer<typeof accountStatusSchema>;

export async function fetchAccountStatus(): Promise<AccountStatus> {
  const { data, error } = await getSupabase().rpc('account_status');
  if (error) throw error;
  return accountStatusSchema.parse(data);
}

export class AccountCleanupError extends Error {
  constructor(public readonly code: string) {
    super(code);
  }
}

async function errorCodeOf(error: unknown): Promise<string> {
  const context = (error as { context?: unknown }).context;
  if (context instanceof Response) {
    const body: unknown = await context.json().catch(() => null);
    const code = (body as { error?: { code?: unknown } } | null)?.error?.code;
    if (typeof code === 'string') return code;
  }
  return 'INTERNAL';
}

/** Edge account-cleanup: 같은 이메일 계정이 따로 있는 빈 새 계정만 지운다. 데이터가 있으면 ACCOUNT_NOT_EMPTY */
export async function cleanupNewAccount(): Promise<void> {
  const { data, error } = await getSupabase().functions.invoke('account-cleanup', { body: {} });
  if (error) throw new AccountCleanupError(await errorCodeOf(error));
  z.object({ deleted: z.literal(true) }).parse(data);
}

export async function listIdentities(): Promise<UserIdentity[]> {
  const { data, error } = await getSupabase().auth.getUserIdentities();
  if (error) throw error;
  return data?.identities ?? [];
}

/** 마지막 1개는 해제하지 않는다(서버 GoTrue도 거부) */
export async function unlinkProvider(provider: string): Promise<void> {
  const identities = await listIdentities();
  if (identities.length <= 1) throw new Error('LAST_LOGIN_METHOD');
  const identity = identities.find((i) => i.provider === provider);
  if (!identity) return;
  const { error } = await getSupabase().auth.unlinkIdentity(identity);
  if (error) throw error;
}

/** Google 연결: 로그인한 계정에 OAuth로 붙인다(Manual Linking 필요) */
export async function linkGoogle(): Promise<void> {
  const { error } = await getSupabase().auth.linkIdentity({
    provider: 'google',
    options: { redirectTo: getOAuthRedirectTo() },
  });
  if (error) throw error;
}

/** 카카오 연결: kakao-oidc exchange(link)로 받은 id_token을 로그인한 계정에 붙인다 */
export async function linkKakaoIdToken(input: { token: string; nonce: string }): Promise<void> {
  const { error } = await getSupabase().auth.linkIdentity({
    provider: 'kakao',
    token: input.token,
    nonce: input.nonce,
  });
  if (error) throw error;
}

/** T-090 계정 삭제 상태 (05_API request/cancel/get) */
export const accountDeletionStatusSchema = z.object({
  status: z.enum(['none', 'pending', 'done']),
  scheduled_at: z.string().nullable(),
});

export type AccountDeletionStatus = z.infer<typeof accountDeletionStatusSchema>;

export const blockedClubSchema = z.object({
  club_id: z.string().uuid(),
  name: z.string(),
  solo: z.boolean(),
});

export type BlockedClub = z.infer<typeof blockedClubSchema>;

export class AccountDeletionError extends Error {
  constructor(
    public readonly code: string,
    public readonly blockedClubs: BlockedClub[] = [],
    public readonly soloClubs: BlockedClub[] = [],
  ) {
    super(code);
  }
}

function parseOwnerTransferDetail(error: unknown): {
  blockedClubs: BlockedClub[];
  soloClubs: BlockedClub[];
} {
  const details = (error as { details?: unknown }).details;
  if (typeof details !== 'string') return { blockedClubs: [], soloClubs: [] };
  try {
    const parsed = JSON.parse(details) as {
      blocked_clubs?: unknown;
      solo_clubs?: unknown;
    };
    return {
      blockedClubs: z.array(blockedClubSchema).catch([]).parse(parsed.blocked_clubs ?? []),
      soloClubs: z.array(blockedClubSchema).catch([]).parse(parsed.solo_clubs ?? []),
    };
  } catch {
    return { blockedClubs: [], soloClubs: [] };
  }
}

export async function fetchAccountDeletionStatus(): Promise<AccountDeletionStatus> {
  const { data, error } = await getSupabase().rpc('get_account_deletion_status');
  if (error) throw error;
  return accountDeletionStatusSchema.parse(data);
}

export async function requestAccountDeletion(input: {
  reason?: string | null;
  deleteSoloClubs?: boolean;
}): Promise<{ scheduled_at: string }> {
  const { data, error } = await getSupabase().rpc('request_account_deletion', {
    p_reason: input.reason ?? null,
    p_delete_solo_clubs: input.deleteSoloClubs ?? false,
  });
  if (error) {
    const code = (error as { message?: string }).message ?? 'INTERNAL';
    if (code.includes('OWNER_TRANSFER_REQUIRED')) {
      const { blockedClubs, soloClubs } = parseOwnerTransferDetail(error);
      throw new AccountDeletionError('OWNER_TRANSFER_REQUIRED', blockedClubs, soloClubs);
    }
    throw new AccountDeletionError(code);
  }
  const parsed = z
    .object({
      scheduled_at: z.string(),
      blocked_clubs: z.array(z.unknown()).optional(),
    })
    .parse(data);
  return { scheduled_at: parsed.scheduled_at };
}

export async function cancelAccountDeletion(): Promise<void> {
  const { error } = await getSupabase().rpc('cancel_account_deletion');
  if (error) throw new AccountDeletionError((error as { message?: string }).message ?? 'INTERNAL');
}

const exportResultSchema = z.object({
  url: z.string().nullable().optional(),
  expires_at: z.string().nullable().optional(),
  data: z.unknown().optional(),
});

export type AccountExportResult = z.infer<typeof exportResultSchema>;

/** Edge account-export: 서명 URL 또는 JSON 인라인 */
export async function exportAccountData(): Promise<AccountExportResult> {
  const { data, error } = await getSupabase().functions.invoke('account-export', { body: {} });
  if (error) {
    const code = await errorCodeOf(error);
    throw new AccountDeletionError(code);
  }
  return exportResultSchema.parse(data);
}
