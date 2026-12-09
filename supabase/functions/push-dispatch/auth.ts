/** PUSH_DISPATCH_SECRET 필수. service_role 대체 인증 없음. 비교는 고정 시간. */

export type AuthCheck =
  | { ok: true }
  | { ok: false; status: 500 | 403; error: string };

/** UTF-8 바이트 고정 시간 비교 (길이 불일치도 early-return 없이 처리) */
export function timingSafeEqualUtf8(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const x = enc.encode(a);
  const y = enc.encode(b);
  const n = Math.max(x.length, y.length);
  let diff = x.length ^ y.length;
  for (let i = 0; i < n; i++) {
    diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  }
  return diff === 0;
}

export function checkPushDispatchAuth(
  authorizationHeader: string | null,
  secret: string | undefined | null,
): AuthCheck {
  if (secret == null || secret.length === 0) {
    return { ok: false, status: 500, error: 'PUSH_DISPATCH_SECRET_MISSING' };
  }
  const expected = `Bearer ${secret}`;
  const presented = authorizationHeader ?? '';
  if (!timingSafeEqualUtf8(presented, expected)) {
    return { ok: false, status: 403, error: 'FORBIDDEN' };
  }
  return { ok: true };
}
