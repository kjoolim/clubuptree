/**
 * 정액(1인 고정) × 참석자 vs 실비 차액 → 장부 방향.
 * collected > actual → 회비 수입(surplus), actual > collected → dues_expense.
 */

export type FlatCashLedgerInput = {
  flatPerPerson: number;
  attendees: number;
  actualTotal: number;
};

export type FlatCashLedgerResult = {
  collected: number;
  difference: number;
  /** 실비가 더 클 때 회비 지출 */
  duesExpense: number;
  /** 정액 합이 더 클 때 회비 수입(surplus) */
  surplusIncome: number;
};

function assertNonNegInt(n: number, label: string): void {
  if (!Number.isInteger(n) || n < 0) {
    throw new Error(`${label} must be a non-negative integer`);
  }
}

export function computeFlatCashLedger(input: FlatCashLedgerInput): FlatCashLedgerResult {
  assertNonNegInt(input.flatPerPerson, 'flatPerPerson');
  assertNonNegInt(input.attendees, 'attendees');
  assertNonNegInt(input.actualTotal, 'actualTotal');
  const collected = input.flatPerPerson * input.attendees;
  const difference = collected - input.actualTotal;
  if (difference >= 0) {
    return { collected, difference, duesExpense: 0, surplusIncome: difference };
  }
  return { collected, difference, duesExpense: -difference, surplusIncome: 0 };
}
