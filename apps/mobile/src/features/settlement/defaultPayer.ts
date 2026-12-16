/**
 * 정산 결제자(수금자) 기본값 — 클럽 총무, 없으면 본인.
 * 실사용 피드백 D / CLU-204.
 */

export type OfficerLike = { user_id: string; title: string };

/** 지금 임기 직책 이름이 '총무'인 회원 */
export function findTreasurerUserId(officers: OfficerLike[]): string | null {
  const hit = officers.find((o) => o.title.trim() === '총무');
  return hit?.user_id ?? null;
}

/** 총무 → 본인 순. 둘 다 없으면 null */
export function pickDefaultPayerUserId(opts: {
  treasurerUserId: string | null | undefined;
  selfUserId: string | null | undefined;
}): string | null {
  return opts.treasurerUserId ?? opts.selfUserId ?? null;
}
