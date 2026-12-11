/** T-015a: 저장된 클럽이 멤버십에 있으면 복원, 클럽이 하나면 자동 선택, 아니면 null(직접 고름) */
export function resolveActiveClubId(
  clubIds: readonly string[],
  savedId: string | null,
): string | null {
  if (savedId && clubIds.includes(savedId)) return savedId;
  if (clubIds.length === 1) return clubIds[0] ?? null;
  return null;
}
