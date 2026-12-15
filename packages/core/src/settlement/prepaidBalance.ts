/**
 * 참가비 선입금 vs 실비 배분 잔액 (원, 정수).
 * balance_policy: to_dues | refund | extra_charge
 */

export type PrepaidBalancePolicy = 'to_dues' | 'refund' | 'extra_charge';

export type PrepaidMemberBalanceInput = {
  /** 확인된 선입금(환급·위약 차감 후) */
  prepaidPaid: number;
  /** 행사 후 본인 실비 배분액 */
  actualShare: number;
  policy: PrepaidBalancePolicy;
};

export type PrepaidMemberBalanceResult = {
  /** prepaidPaid - actualShare (양수=회원에게 남을 돈, 음수=추가 청구) */
  difference: number;
  /** 회비 적립액 */
  toDues: number;
  /** 환급액 */
  refund: number;
  /** 추가 청구액 */
  extraCharge: number;
};

function assertNonNegInt(n: number, label: string): void {
  if (!Number.isInteger(n) || n < 0) {
    throw new Error(`${label} must be a non-negative integer`);
  }
}

/** 회원 1인 선입금 잔액 배분 */
export function computePrepaidMemberBalance(
  input: PrepaidMemberBalanceInput,
): PrepaidMemberBalanceResult {
  assertNonNegInt(input.prepaidPaid, 'prepaidPaid');
  assertNonNegInt(input.actualShare, 'actualShare');
  const difference = input.prepaidPaid - input.actualShare;
  if (difference === 0) {
    return { difference: 0, toDues: 0, refund: 0, extraCharge: 0 };
  }
  if (difference > 0) {
    if (input.policy === 'refund') {
      return { difference, toDues: 0, refund: difference, extraCharge: 0 };
    }
    // to_dues 또는 extra_charge 정책이어도 잉여는 회비 적립이 기본
    return { difference, toDues: difference, refund: 0, extraCharge: 0 };
  }
  const shortfall = -difference;
  if (input.policy === 'to_dues') {
    // 부족분은 회비에서 메우는 클럽 부담 — 회원 추가 청구 없음
    return { difference, toDues: 0, refund: 0, extraCharge: 0 };
  }
  return { difference, toDues: 0, refund: 0, extraCharge: shortfall };
}
