/** 골프 랭킹 기본 탭: 기록이 더 많은 쪽(필드/스크린). 동률·둘 다 없으면 스크린 */
export function preferredHandicapKind(screenGames: number, fieldGames: number): "screen" | "field" {
  if (fieldGames > screenGames) return "field";
  return "screen";
}

export function totalGames(rows: readonly { games: number }[]): number {
  return rows.reduce((sum, r) => sum + (r.games > 0 ? r.games : 0), 0);
}
