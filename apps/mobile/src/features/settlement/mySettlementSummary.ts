/** CLU-186 PR4: 홈·일정 카드용 내 정산 한 줄 */

export type TransferStatus = 'none' | 'claimed' | 'confirmed';

export type MySettlementSummary = {
  item_id: string;
  title: string;
  amount: number;
  transfer_status: TransferStatus;
  delta: number | null;
};

export function transferStatusLabelKey(status: TransferStatus): string {
  if (status === 'none') return 'settlement.summary.beforeTransfer';
  if (status === 'claimed') return 'settlement.summary.waiting';
  return 'settlement.summary.done';
}

/** 여러 줄 중 액션이 필요한 것(미송금·확인 대기) 우선, 없으면 첫 줄 */
export function pickMySettlementSummary(rows: MySettlementSummary[]): MySettlementSummary | null {
  if (rows.length === 0) return null;
  const pending = rows.find((r) => r.transfer_status === 'none');
  if (pending) return pending;
  const waiting = rows.find((r) => r.transfer_status === 'claimed');
  if (waiting) return waiting;
  return rows[0] ?? null;
}
