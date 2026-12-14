/**
 * TC-WEB-04 / 03 §15.4 — 경기·점수 입력 중에는 새 버전 안내를 띄우지 않는다.
 * (강제 리로드 금지; 경로를 벗어나면 다시 노출)
 */
const BUSY_PATTERNS: readonly RegExp[] = [
  /^\/match\/new(\/|$)/,
  /^\/match\/[^/]+\/dispute(\/|$)/,
  /^\/session\/[^/]+\/game(\/|$)/,
  /^\/event\/[^/]+\/bulk-results(\/|$)/,
  /^\/event\/[^/]+\/teams(\/|$)/,
  /^\/event\/[^/]+\/groups(\/|$)/,
];

export function isBusyUpdatePath(pathname: string): boolean {
  const path = pathname.split('?')[0] ?? pathname;
  return BUSY_PATTERNS.some((re) => re.test(path));
}
