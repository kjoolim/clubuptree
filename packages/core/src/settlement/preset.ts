/**
 * 클럽 기본 정산 프리셋 → 일정/항목 초기값.
 */

export type SettlementPreset =
  | 'golf_monthly'
  | 'flat_cash'
  | 'split_transfer'
  | 'dues_all'
  | 'self_pay';

export type SettlementPresetConfig = {
  /** flat_cash 1인 정액 */
  flatAmount?: number;
  /** golf_monthly 기본 참가비 */
  prepaidAmount?: number;
  prepaidBalancePolicy?: 'to_dues' | 'refund' | 'extra_charge';
  /** 납부 방법 기본(없으면 프리셋 기본) */
  defaultMethod?: 'transfer' | 'cash';
};

export const SETTLEMENT_PRESETS: readonly SettlementPreset[] = [
  'golf_monthly',
  'flat_cash',
  'split_transfer',
  'dues_all',
  'self_pay',
] as const;

export type AppliedSettlementDefaults = {
  payerType: 'club_dues' | 'treasurer' | 'member' | 'self_pay' | 'sponsor';
  splitType: 'equal' | 'tiered' | 'manual';
  enablePrepaid: boolean;
  prepaidAmount: number;
  prepaidBalancePolicy: 'to_dues' | 'refund' | 'extra_charge';
  defaultMethod: 'transfer' | 'cash';
  flatAmount: number | null;
};

/** 프리셋 → 일정 정산 초기값 */
export function applySettlementPreset(
  preset: SettlementPreset,
  config: SettlementPresetConfig = {},
): AppliedSettlementDefaults {
  switch (preset) {
    case 'golf_monthly':
      return {
        payerType: 'treasurer',
        splitType: 'equal',
        enablePrepaid: true,
        prepaidAmount: config.prepaidAmount ?? 0,
        prepaidBalancePolicy: config.prepaidBalancePolicy ?? 'to_dues',
        defaultMethod: config.defaultMethod ?? 'transfer',
        flatAmount: null,
      };
    case 'flat_cash':
      return {
        payerType: 'treasurer',
        splitType: 'equal',
        enablePrepaid: false,
        prepaidAmount: 0,
        prepaidBalancePolicy: 'to_dues',
        defaultMethod: config.defaultMethod ?? 'cash',
        flatAmount: config.flatAmount ?? 0,
      };
    case 'split_transfer':
      return {
        payerType: 'treasurer',
        splitType: 'equal',
        enablePrepaid: false,
        prepaidAmount: 0,
        prepaidBalancePolicy: 'to_dues',
        defaultMethod: config.defaultMethod ?? 'transfer',
        flatAmount: null,
      };
    case 'dues_all':
      return {
        payerType: 'club_dues',
        splitType: 'equal',
        enablePrepaid: false,
        prepaidAmount: 0,
        prepaidBalancePolicy: 'to_dues',
        defaultMethod: config.defaultMethod ?? 'transfer',
        flatAmount: null,
      };
    case 'self_pay':
      return {
        payerType: 'self_pay',
        splitType: 'equal',
        enablePrepaid: false,
        prepaidAmount: 0,
        prepaidBalancePolicy: 'to_dues',
        defaultMethod: config.defaultMethod ?? 'cash',
        flatAmount: null,
      };
    default: {
      const _exhaustive: never = preset;
      throw new Error(`unknown preset: ${_exhaustive}`);
    }
  }
}
