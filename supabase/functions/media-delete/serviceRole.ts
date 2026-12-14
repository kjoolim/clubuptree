/** service_role Bearer 판정 (T-075). 시크릿 값은 로그·응답에 쓰지 않는다. */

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

/** Authorization: Bearer <SUPABASE_SERVICE_ROLE_KEY> 일 때만 true */
export function isServiceRoleBearer(
  authorization: string | null,
  serviceKey: string,
): boolean {
  if (!authorization || serviceKey.length === 0) return false;
  const expected = `Bearer ${serviceKey}`;
  return timingSafeEqualUtf8(authorization, expected);
}
