/** RPC 오류 코드(05_API 1.3). 알 수 없으면 null */
export function rpcErrorCode(error: unknown): string | null {
  const message = (error as { message?: unknown } | null)?.message;
  return typeof message === 'string' && /^[A-Z_]+$/.test(message) ? message : null;
}

/** 초대 미리보기·가입 실패를 SCR-011 사유로 매핑 (FR-A02, A15) */
export type InviteBlockReason = 'invalid' | 'blocked';

export function inviteBlockReason(error: unknown): InviteBlockReason | null {
  const code = rpcErrorCode(error);
  if (code === 'REJOIN_BLOCKED') return 'blocked';
  if (code === 'INVITE_INVALID') return 'invalid';
  return null;
}

export function parseInviteBlockReason(raw: string | string[] | undefined): InviteBlockReason {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return value === 'blocked' ? 'blocked' : 'invalid';
}
