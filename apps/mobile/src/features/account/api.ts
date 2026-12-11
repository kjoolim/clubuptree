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
