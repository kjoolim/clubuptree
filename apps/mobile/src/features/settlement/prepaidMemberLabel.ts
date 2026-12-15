import type { MyPrepaidPayment } from './api';

/** 홈·상세 칩용 상태 키 (settlement.prepaid.summary.status.*) */
export function prepaidStatusLabelKey(
  status: MyPrepaidPayment['status'] | null | undefined,
): string {
  if (status === 'confirmed') return 'settlement.prepaid.summary.status.confirmed';
  if (status === 'claimed') return 'settlement.prepaid.summary.status.claimed';
  return 'settlement.prepaid.summary.status.none';
}

export function prepaidBalanceLabelKey(
  balance: number | null | undefined,
  policy: 'to_dues' | 'refund' | 'extra_charge' | null | undefined,
): string | null {
  if (balance == null || balance === 0) return null;
  if (balance > 0) {
    return policy === 'to_dues'
      ? 'settlement.prepaid.balance.toDues'
      : 'settlement.prepaid.balance.refund';
  }
  return 'settlement.prepaid.balance.extra';
}
