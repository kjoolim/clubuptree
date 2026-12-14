/** 앱 내부 경로만 허용 (오픈 리다이렉트·프로토콜 상대 URL 방지). */

export const SAFE_APP_PATH_MAX_LENGTH = 2048;

function hasControlChars(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

/** percent-encoding을 풀되, 잘못된 인코딩이면 null */
function decodeUntilStable(value: string): string | null {
  let current = value;
  for (let i = 0; i < 8; i += 1) {
    let decoded: string;
    try {
      decoded = decodeURIComponent(current);
    } catch {
      return null;
    }
    if (decoded === current) return current;
    current = decoded;
  }
  return current;
}

/**
 * 단일 후보 문자열이 앱 상대 경로로 안전한지 (인코딩 전·후 각각).
 * - '/'로 시작, 두 번째가 '/'·'\\' 아님
 * - 스킴·호스트 없음 (프로토콜 상대·절대 URL 거부)
 * - 제어문자·개행·탭 없음, 길이 제한
 */
function isStructurallySafeAppPath(path: string): boolean {
  if (path.length === 0 || path.length > SAFE_APP_PATH_MAX_LENGTH) return false;
  if (hasControlChars(path)) return false;
  if (!path.startsWith('/')) return false;
  if (path.length >= 2 && (path[1] === '/' || path[1] === '\\')) return false;
  // 일부 UA는 '\'를 '/'로 취급 → 경로 어디에든 있으면 거부
  if (path.includes('\\')) return false;
  // 절대 URL·스킴 (예: https://…, javascript:…) — '/'로 시작하지 않으면 위에서 이미 거부
  // 방어: '/http:…' 형태나 쿼리 전 세그먼트에 스킴이 보이는 경우
  const pathOnly = path.split(/[?#]/, 1)[0] ?? path;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(pathOnly.slice(1))) return false;
  return true;
}

/**
 * 로그인 returnTo·딥링크 등 앱 내부 이동에만 쓸 경로인지.
 * `unknown`을 받아 null/비문자도 거부한다.
 */
export function isSafeAppPath(path: unknown): path is string {
  if (typeof path !== 'string') return false;
  if (!isStructurallySafeAppPath(path)) return false;

  const decoded = decodeUntilStable(path);
  if (decoded === null) return false;
  if (decoded !== path && !isStructurallySafeAppPath(decoded)) return false;

  return true;
}
