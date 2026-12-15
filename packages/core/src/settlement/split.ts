/**
 * 월례회 항목 정산 배분 (고정·제외·끝전).
 * 금액 단위: 원(bigint과 동일, 정수).
 */

export type SettlementSplitType = 'equal' | 'tiered' | 'manual';
export type SettlementTier = 'member' | 'guest' | 'exempt';
export type RemainderRound = 'none' | '100' | '1000';
export type RemainderBearer = 'treasurer' | 'club_dues';

export type SettlementLineInput = {
  userId: string;
  /** 나눔에서 제외하면 false */
  included: boolean;
  /** 잠금(🔒) — 재배분 대상 아님 */
  fixed: boolean;
  /** 현재 금액(고정 시 유지, manual이면 그대로) */
  amount: number;
  /** 게스트 수(본인 제외). tiered 시 guest 요금에 가산 */
  guestCount?: number;
  tier?: SettlementTier;
};

export type TierFees = {
  member: number;
  guest: number;
  exempt: number;
};

export type SplitSettlementInput = {
  totalAmount: number;
  splitType: SettlementSplitType;
  lines: readonly SettlementLineInput[];
  tierFees?: TierFees;
  remainderRound?: RemainderRound;
  /** 끝전을 부담할 회원(총무). club_dues면 null */
  remainderBearerUserId?: string | null;
  remainderBearer?: RemainderBearer;
};

export type SettlementLineResult = {
  userId: string;
  included: boolean;
  fixed: boolean;
  amount: number;
};

export type SplitSettlementResult = {
  lines: SettlementLineResult[];
  /** 포함·배분된 합계 */
  allocatedSum: number;
  /** totalAmount - allocatedSum (끝전 처리 전) */
  difference: number;
  /** 끝전 반올림으로 생긴 차액(총무/회비 부담분) */
  remainder: number;
};

function assertNonNegInt(n: number, label: string): void {
  if (!Number.isInteger(n) || n < 0) {
    throw new Error(`${label} must be a non-negative integer`);
  }
}

/** floor 나눗셈 후 나머지 원을 앞에서부터 +1 */
function divideEqual(total: number, count: number): number[] {
  if (count <= 0) return [];
  const base = Math.floor(total / count);
  const rem = total - base * count;
  const out = Array.from({ length: count }, () => base);
  for (let i = 0; i < rem; i += 1) {
    out[i] = (out[i] ?? 0) + 1;
  }
  return out;
}

function roundToUnit(amount: number, unit: number): number {
  return Math.round(amount / unit) * unit;
}

/**
 * 총액에서 고정분을 뺀 나머지를 미고정 참가자에게 배분한다.
 * self_pay·정산 없음은 호출하지 않는다.
 */
export function splitSettlement(input: SplitSettlementInput): SplitSettlementResult {
  assertNonNegInt(input.totalAmount, 'totalAmount');
  const remainderRound = input.remainderRound ?? 'none';
  const remainderBearer = input.remainderBearer ?? 'treasurer';

  if (input.splitType === 'manual') {
    const lines = input.lines.map((l) => ({
      userId: l.userId,
      included: l.included,
      fixed: l.fixed,
      amount: l.included ? (Number.isInteger(l.amount) && l.amount >= 0 ? l.amount : 0) : 0,
    }));
    return finalize(lines, input.totalAmount, remainderRound, remainderBearer, input.remainderBearerUserId);
  }

  if (input.splitType === 'tiered') {
    const fees = input.tierFees ?? { member: 0, guest: 0, exempt: 0 };
    assertNonNegInt(fees.member, 'tierFees.member');
    assertNonNegInt(fees.guest, 'tierFees.guest');
    assertNonNegInt(fees.exempt, 'tierFees.exempt');

    const lines: SettlementLineResult[] = input.lines.map((l) => {
      if (!l.included) {
        return { userId: l.userId, included: false, fixed: l.fixed, amount: 0 };
      }
      if (l.fixed) {
        assertNonNegInt(l.amount, 'fixed amount');
        return { userId: l.userId, included: true, fixed: true, amount: l.amount };
      }
      const tier = l.tier ?? 'member';
      const base =
        tier === 'exempt' ? fees.exempt : tier === 'guest' ? fees.guest : fees.member;
      const guests = Math.max(0, Math.floor(l.guestCount ?? 0));
      const amount = base + guests * fees.guest;
      return { userId: l.userId, included: true, fixed: false, amount };
    });
    return finalize(lines, input.totalAmount, remainderRound, remainderBearer, input.remainderBearerUserId);
  }

  // equal
  const included = input.lines.filter((l) => l.included);
  const fixedSum = included.filter((l) => l.fixed).reduce((s, l) => {
    assertNonNegInt(l.amount, 'fixed amount');
    return s + l.amount;
  }, 0);
  const unfixed = included.filter((l) => !l.fixed);
  const pool = Math.max(0, input.totalAmount - fixedSum);
  const shares = divideEqual(pool, unfixed.length);

  const shareByUser = new Map<string, number>();
  unfixed.forEach((l, i) => shareByUser.set(l.userId, shares[i] ?? 0));

  const lines: SettlementLineResult[] = input.lines.map((l) => {
    if (!l.included) {
      return { userId: l.userId, included: false, fixed: l.fixed, amount: 0 };
    }
    if (l.fixed) {
      return { userId: l.userId, included: true, fixed: true, amount: l.amount };
    }
    return {
      userId: l.userId,
      included: true,
      fixed: false,
      amount: shareByUser.get(l.userId) ?? 0,
    };
  });

  return finalize(lines, input.totalAmount, remainderRound, remainderBearer, input.remainderBearerUserId);
}

function finalize(
  lines: SettlementLineResult[],
  totalAmount: number,
  remainderRound: RemainderRound,
  remainderBearer: RemainderBearer,
  remainderBearerUserId: string | null | undefined,
): SplitSettlementResult {
  let next = lines.map((l) => ({ ...l }));
  let remainder = 0;

  if (remainderRound !== 'none') {
    const unit = remainderRound === '100' ? 100 : 1000;
    let roundedSum = 0;
    next = next.map((l) => {
      if (!l.included || l.amount === 0) return l;
      const amount = roundToUnit(l.amount, unit);
      roundedSum += amount;
      return { ...l, amount };
    });
    remainder = totalAmount - roundedSum;
    if (remainder !== 0 && remainderBearer === 'treasurer' && remainderBearerUserId) {
      const idx = next.findIndex((l) => l.userId === remainderBearerUserId && l.included);
      const row = idx >= 0 ? next[idx] : undefined;
      if (row) {
        next[idx] = {
          ...row,
          amount: Math.max(0, row.amount + remainder),
        };
        remainder = totalAmount - next.filter((l) => l.included).reduce((s, l) => s + l.amount, 0);
      }
    }
    // club_dues: remainder stays as difference for ledger; lines keep rounded amounts
  }

  const allocatedSum = next.filter((l) => l.included).reduce((s, l) => s + l.amount, 0);
  return {
    lines: next,
    allocatedSum,
    difference: totalAmount - allocatedSum,
    remainder,
  };
}

/** 저장 전 차액 경고용 */
export function settlementNeedsBalanceWarning(result: SplitSettlementResult): boolean {
  return result.difference !== 0;
}
