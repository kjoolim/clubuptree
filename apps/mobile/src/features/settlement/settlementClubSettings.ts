import {
  applySettlementPreset,
  SETTLEMENT_PRESETS,
  type LateCancelPolicy,
  type SettlementPreset,
  type SettlementPresetConfig,
} from '@clubuptree/core';

export type ClubSettlementSettings = {
  settlement_preset: SettlementPreset | null;
  settlement_preset_config: SettlementPresetConfig;
  cancel_deadline_days: number | null;
  late_cancel_policy: LateCancelPolicy | null;
  late_cancel_percent: number | null;
};

export type SettlementSettingsValidation =
  | { ok: true }
  | { ok: false; reason: 'deadline' | 'percent' | 'prepaid' | 'flat' | 'method' | 'policy' };

export const PRESET_ORDER = SETTLEMENT_PRESETS;

/** 설정 저장 전 검증 (CLU-186 PR3) */
export function validateClubSettlementSettings(
  settings: ClubSettlementSettings,
): SettlementSettingsValidation {
  const { settlement_preset: preset, settlement_preset_config: config } = settings;
  if (preset != null && !(PRESET_ORDER as readonly string[]).includes(preset)) {
    return { ok: false, reason: 'policy' };
  }
  if (config.defaultMethod != null && config.defaultMethod !== 'transfer' && config.defaultMethod !== 'cash') {
    return { ok: false, reason: 'method' };
  }
  if (preset === 'golf_monthly') {
    const amount = config.prepaidAmount ?? 0;
    if (!Number.isInteger(amount) || amount < 0) return { ok: false, reason: 'prepaid' };
  }
  if (preset === 'flat_cash') {
    const amount = config.flatAmount ?? 0;
    if (!Number.isInteger(amount) || amount < 0) return { ok: false, reason: 'flat' };
  }
  const days = settings.cancel_deadline_days;
  if (days != null && (!Number.isInteger(days) || days < 0 || days > 30)) {
    return { ok: false, reason: 'deadline' };
  }
  const policy = settings.late_cancel_policy;
  if (
    policy != null &&
    policy !== 'full_charge' &&
    policy !== 'percent_charge' &&
    policy !== 'substitute_first'
  ) {
    return { ok: false, reason: 'policy' };
  }
  if (policy === 'percent_charge') {
    const pct = settings.late_cancel_percent;
    if (pct == null || !Number.isInteger(pct) || pct < 0 || pct > 100) {
      return { ok: false, reason: 'percent' };
    }
  }
  return { ok: true };
}

/** 클럽 설정 줄 요약 */
export function settlementPresetSummaryKey(preset: SettlementPreset | null): string {
  if (!preset) return 'club.settings.settlement.preset.none';
  return `club.settings.settlement.preset.${preset}.title`;
}

export function lateCancelSettingsSummary(input: {
  days: number | null;
  policy: LateCancelPolicy | null;
  percent: number | null;
}): { key: string; params?: Record<string, number> } | null {
  if (input.days == null || input.policy == null) return null;
  if (input.policy === 'full_charge') {
    return { key: 'club.settings.settlement.lateCancel.summary.full', params: { days: input.days } };
  }
  if (input.policy === 'percent_charge') {
    return {
      key: 'club.settings.settlement.lateCancel.summary.percent',
      params: { days: input.days, percent: input.percent ?? 0 },
    };
  }
  return {
    key: 'club.settings.settlement.lateCancel.summary.substitute',
    params: { days: input.days },
  };
}

/** 미대체 시 처리 안내 미리보기 키 */
export function lateCancelUnresolvedPreviewKey(policy: LateCancelPolicy | null): string | null {
  if (!policy) return null;
  return `club.settings.settlement.lateCancel.preview.${policy}`;
}

export function appliedPresetDefaults(preset: SettlementPreset, config: SettlementPresetConfig) {
  return applySettlementPreset(preset, config);
}
