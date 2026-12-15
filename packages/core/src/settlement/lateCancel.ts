/**
 * 임박 취소 위약 금액 산정 (원, 정수).
 * substitute_first는 대체 성공 시 0, 실패·미대체 시 full과 동일하게 전액.
 */

export type LateCancelPolicy = 'full_charge' | 'percent_charge' | 'substitute_first';

export type LateCancelFeeInput = {
  /** 기준 금액(보통 선입금·1인 참가비) */
  baseAmount: number;
  policy: LateCancelPolicy;
  /** percent_charge일 때 0~100 */
  percent?: number;
  /** substitute_first: 대체 성공 여부. 없으면(미정) 전액 부담으로 본다 */
  substituted?: boolean;
};

function assertNonNegInt(n: number, label: string): void {
  if (!Number.isInteger(n) || n < 0) {
    throw new Error(`${label} must be a non-negative integer`);
  }
}

/** 임박 취소 위약금 */
export function computeLateCancelFee(input: LateCancelFeeInput): number {
  assertNonNegInt(input.baseAmount, 'baseAmount');
  if (input.policy === 'substitute_first') {
    if (input.substituted === true) return 0;
    return input.baseAmount;
  }
  if (input.policy === 'full_charge') {
    return input.baseAmount;
  }
  const pct = input.percent ?? 0;
  if (!Number.isInteger(pct) || pct < 0 || pct > 100) {
    throw new Error('percent must be an integer 0..100');
  }
  return Math.floor((input.baseAmount * pct) / 100);
}
