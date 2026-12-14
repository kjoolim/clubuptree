/** 진행자 후보 검색 — 고른 사람은 검색어와 달라도 목록에 남긴다 (CLU-170 A2) */
export function filterFacilitatorCandidates<T extends { user_id: string; name: string }>(
  members: T[],
  query: string,
  selectedIds: readonly string[],
): T[] {
  const q = query.trim().toLowerCase();
  if (!q) return members;
  const selected = new Set(selectedIds);
  return members.filter((m) => selected.has(m.user_id) || m.name.toLowerCase().includes(q));
}

export function toggleFacilitatorId(selectedIds: readonly string[], userId: string): string[] {
  return selectedIds.includes(userId)
    ? selectedIds.filter((id) => id !== userId)
    : [...selectedIds, userId];
}
