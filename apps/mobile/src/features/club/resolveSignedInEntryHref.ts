/**
 * 로그인·세션 복원 후 첫 화면 (SCR-001 → SCR-005|/home).
 * 마지막 활성 클럽이 있으면 클럽 홈, 클럽만 있으면 전환, 없으면 시작.
 */
export function resolveSignedInEntryHref(input: {
  clubCount: number;
  activeClubId: string | null;
}): '/home' | '/club/switch' | '/start' {
  if (input.activeClubId) return '/home';
  if (input.clubCount > 0) return '/club/switch';
  return '/start';
}
