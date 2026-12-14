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

/**
 * 앱 미가입(명부 자리 계정) 판정 — user_id 유무가 아니라 profiles.is_placeholder.
 * 클라이언트는 list_roster_members(활성 명부만) 교집합으로 같은 조건을 쓴다 (CLU-170 A3).
 */
export function placeholderUserIds(roster: readonly { user_id: string }[]): Set<string> {
  return new Set(roster.map((r) => r.user_id));
}

/** 진행자로 고를 수 있는 회원만 (명부 자리 계정 제외) */
export function selectableFacilitatorIds(
  selectedIds: readonly string[],
  placeholders: ReadonlySet<string>,
): string[] {
  return selectedIds.filter((id) => !placeholders.has(id));
}
