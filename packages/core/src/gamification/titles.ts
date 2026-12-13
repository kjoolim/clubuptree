/**
 * 칭호 해금·장착 판정 (FR-C03, 04 §6). P1이지만 시드·RPC와 규칙을 맞춤.
 */

export type TitleUnlock = { level: number } | { badge: string };

export type TitleDef = {
  code: string;
  nameKey: string;
  unlock: TitleUnlock;
};

/** 시드 예시 (PRD: 개근왕·싱글 핸디캐퍼·족구 철벽) */
export const DEFAULT_TITLES: readonly TitleDef[] = [
  {
    code: 'attendance_king',
    nameKey: 'honorTitle.attendance_king.name',
    unlock: { badge: 'attend_10' },
  },
  {
    code: 'single_handicapper',
    nameKey: 'honorTitle.single_handicapper.name',
    unlock: { level: 10 },
  },
  {
    code: 'jokgu_ironwall',
    nameKey: 'honorTitle.jokgu_ironwall.name',
    unlock: { badge: 'win_10_row' },
  },
] as const;

export function isTitleUnlocked(
  unlock: TitleUnlock,
  ctx: { level: number; ownedBadgeCodes: readonly string[] },
): boolean {
  if ('level' in unlock) {
    return ctx.level >= unlock.level;
  }
  return ctx.ownedBadgeCodes.includes(unlock.badge);
}
