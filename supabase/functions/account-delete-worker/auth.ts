/** ACCOUNT_DELETE_WORKER_SECRET 필수. service_role 대체 인증 없음. */

export type AuthCheck =
  | { ok: true }
  | { ok: false; status: 500 | 403; error: string };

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

export function checkWorkerAuth(
  authorizationHeader: string | null,
  secret: string | undefined | null,
): AuthCheck {
  if (secret == null || secret.length === 0) {
    return { ok: false, status: 500, error: 'ACCOUNT_DELETE_WORKER_SECRET_MISSING' };
  }
  const expected = `Bearer ${secret}`;
  const presented = authorizationHeader ?? '';
  if (!timingSafeEqualUtf8(presented, expected)) {
    return { ok: false, status: 403, error: 'FORBIDDEN' };
  }
  return { ok: true };
}
