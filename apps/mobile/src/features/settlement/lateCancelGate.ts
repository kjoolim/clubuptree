import { computeLateCancelFee, type LateCancelPolicy } from '@clubuptree/core';

import type { ClubLateCancelSettings } from './api';

export type LateCancelGateInput = {
  startsAt: string;
  settings: ClubLateCancelSettings;
  /** 기준 금액(선입금·참가비). 없으면 시트에 금액 없이 정책만 */
  baseAmount?: number | null;
  nowMs?: number;
};

export type LateCancelGateResult =
  | { needed: false }
  | {
      needed: true;
      policy: LateCancelPolicy;
      percent: number | null;
      feeAmount: number;
      baseAmount: number;
    };

/** 일정 시작 전·취소 마감이 지났고 정책이 있으면 확인 시트 필요 */
export function evaluateLateCancelGate(input: LateCancelGateInput): LateCancelGateResult {
  const { settings } = input;
  if (settings.cancel_deadline_days == null || settings.late_cancel_policy == null) {
    return { needed: false };
  }
  const now = input.nowMs ?? Date.now();
  const starts = Date.parse(input.startsAt);
  if (!Number.isFinite(starts) || starts <= now) {
    return { needed: false };
  }
  const deadlineMs = starts - settings.cancel_deadline_days * 24 * 60 * 60 * 1000;
  if (now < deadlineMs) {
    return { needed: false };
  }
  const base = Math.max(0, Math.floor(input.baseAmount ?? 0));
  const policy = settings.late_cancel_policy;
  const percent = settings.late_cancel_percent;
  const feeAmount = computeLateCancelFee({
    baseAmount: base,
    policy,
    percent: percent ?? undefined,
    substituted: false,
  });
  return {
    needed: true,
    policy,
    percent,
    feeAmount,
    baseAmount: base,
  };
}

/** i18n 키: settlement.lateCancel.sheet.* */
export function lateCancelSheetMessageKey(
  policy: LateCancelPolicy,
): 'full' | 'percent' | 'substitute' {
  if (policy === 'full_charge') return 'full';
  if (policy === 'percent_charge') return 'percent';
  return 'substitute';
}
