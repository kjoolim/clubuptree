/** PUSH_DISPATCH_SECRET 필수. service_role 대체 인증 없음. */

export type AuthCheck =
  | { ok: true }
  | { ok: false; status: 500 | 403; error: string };

export function checkPushDispatchAuth(
  authorizationHeader: string | null,
  secret: string | undefined | null,
): AuthCheck {
  if (secret == null || secret.length === 0) {
    return { ok: false, status: 500, error: 'PUSH_DISPATCH_SECRET_MISSING' };
  }
  const expected = `Bearer ${secret}`;
  if (authorizationHeader !== expected) {
    return { ok: false, status: 403, error: 'FORBIDDEN' };
  }
  return { ok: true };
}
