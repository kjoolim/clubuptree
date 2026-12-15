import {
  splitSettlement,
  type RemainderBearer,
  type RemainderRound,
  type SettlementSplitType,
  type SplitSettlementResult,
} from '@clubuptree/core';

import type { SettlementLine, SplitType } from './api';

export type LocalLine = {
  userId: string;
  name: string;
  isPlaceholder: boolean;
  included: boolean;
  fixed: boolean;
  amount: number;
  tier: 'member' | 'guest' | 'exempt';
  guestCount: number;
};

export function linesFromApi(rows: SettlementLine[]): LocalLine[] {
  return rows.map((r) => ({
    userId: r.user_id,
    name: r.name,
    isPlaceholder: r.is_placeholder,
    included: r.included,
    fixed: r.amount_fixed,
    amount: r.amount,
    tier: r.tier,
    guestCount: r.guest_count,
  }));
}

export function redistribute(
  lines: LocalLine[],
  totalAmount: number,
  splitType: SplitType,
  opts?: {
    tierFees?: { member: number; guest: number; exempt: number };
    remainderRound?: RemainderRound;
    remainderBearer?: RemainderBearer;
    remainderBearerUserId?: string | null;
  },
): SplitSettlementResult {
  return splitSettlement({
    totalAmount,
    splitType: splitType as SettlementSplitType,
    lines: lines.map((l) => ({
      userId: l.userId,
      included: l.included,
      fixed: l.fixed,
      amount: l.amount,
      guestCount: l.guestCount,
      tier: l.tier,
    })),
    tierFees: opts?.tierFees,
    remainderRound: opts?.remainderRound ?? 'none',
    remainderBearer: opts?.remainderBearer ?? 'treasurer',
    remainderBearerUserId: opts?.remainderBearerUserId ?? null,
  });
}

/** core 결과를 LocalLine에 반영(이름 등 유지) */
export function applySplitResult(lines: LocalLine[], result: SplitSettlementResult): LocalLine[] {
  const byId = new Map(result.lines.map((l) => [l.userId, l]));
  return lines.map((row) => {
    const next = byId.get(row.userId);
    if (!next) return row;
    return {
      ...row,
      included: next.included,
      fixed: next.fixed,
      amount: next.amount,
    };
  });
}
