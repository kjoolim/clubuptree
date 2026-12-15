import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, TextInput, View } from 'react-native';

import type { LateCancelPolicy, SettlementPreset } from '@clubuptree/core';

import { Banner } from '../../../ui/Banner';
import { Button } from '../../../ui/Button';
import { Chip } from '../../../ui/Chip';
import { useTheme } from '../../../ui/theme';
import { fontFamily, tabularNums } from '../../../ui/tokens';
import {
  getClubSettlementSettings,
  updateClubSettlementSettings,
  type ClubSettlementSettingsRow,
} from '../../settlement/api';
import {
  lateCancelUnresolvedPreviewKey,
  PRESET_ORDER,
  validateClubSettlementSettings,
} from '../../settlement/settlementClubSettings';

type Props = {
  clubId: string;
  editable: boolean;
  onError: () => void;
  onChange?: (next: ClubSettlementSettingsRow) => void;
};

/** CLU-186 PR3: 클럽 정산 방식 프리셋 + 임박 취소 규칙 */
export function SettlementClubSettings({ clubId, editable, onError, onChange }: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const [value, setValue] = useState<ClubSettlementSettingsRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    void getClubSettlementSettings(clubId)
      .then(setValue)
      .catch(onError);
  }, [clubId, onError]);

  const previewKey = useMemo(
    () => lateCancelUnresolvedPreviewKey(value?.late_cancel_policy ?? null),
    [value?.late_cancel_policy],
  );

  async function persist(next: ClubSettlementSettingsRow) {
    const check = validateClubSettlementSettings(next);
    if (!check.ok) {
      setLocalError(t(`club.settings.settlement.validation.${check.reason}`));
      return;
    }
    setLocalError(null);
    setBusy(true);
    try {
      const saved = await updateClubSettlementSettings(clubId, {
        settlement_preset: next.settlement_preset,
        settlement_preset_config: next.settlement_preset_config,
        cancel_deadline_days: next.cancel_deadline_days,
        late_cancel_policy: next.late_cancel_policy,
        late_cancel_percent: next.late_cancel_percent,
      });
      setValue(saved);
      onChange?.(saved);
    } catch {
      onError();
    } finally {
      setBusy(false);
    }
  }

  function patchLocal(patch: Partial<ClubSettlementSettingsRow>) {
    if (!value) return;
    setValue({ ...value, ...patch });
  }

  function selectPreset(preset: SettlementPreset) {
    if (!value || !editable || busy) return;
    const next: ClubSettlementSettingsRow = {
      ...value,
      settlement_preset: preset,
      settlement_preset_config: {
        ...value.settlement_preset_config,
      },
    };
    void persist(next);
  }

  function saveDetails() {
    if (!value || !editable) return;
    void persist(value);
  }

  if (!value) return null;

  const inputStyle = {
    ...theme.text.body,
    minHeight: theme.size.touchMin,
    borderWidth: 1,
    borderColor: theme.colors.lineStrong,
    borderRadius: theme.radius.md,
    paddingHorizontal: theme.space[3],
    backgroundColor: theme.colors.surface,
    color: theme.colors.ink,
    ...tabularNums,
  } as const;

  const preset = value.settlement_preset;
  const config = value.settlement_preset_config;

  return (
    <View style={{ gap: theme.space[4] }}>
      {!editable ? (
        <Banner tone="info" message={t('club.settings.settlement.readOnly')} />
      ) : null}
      {localError ? <Banner tone="danger" message={localError} /> : null}

      <View style={{ gap: theme.space[2] }}>
        <Text accessibilityRole="header" style={{ ...theme.text.heading, color: theme.colors.ink }}>
          {t('club.settings.settlement.presetSection')}
        </Text>
        <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
          {t('club.settings.settlement.presetHint')}
        </Text>
        {PRESET_ORDER.map((id) => {
          const selected = preset === id;
          return (
            <Pressable
              key={id}
              accessibilityRole="radio"
              accessibilityState={{ selected, disabled: !editable || busy }}
              accessibilityLabel={t(`club.settings.settlement.preset.${id}.title`)}
              disabled={!editable || busy}
              onPress={() => selectPreset(id)}
              style={{
                minHeight: theme.size.touchMin,
                borderWidth: 1,
                borderColor: selected ? theme.colors.brand : theme.colors.lineSoft,
                borderRadius: theme.radius.md,
                padding: theme.space[3],
                backgroundColor: selected ? theme.colors.brandSoft : theme.colors.surface,
                gap: theme.space[1],
              }}
            >
              <Text
                style={{
                  ...theme.text.label,
                  fontFamily: fontFamily.semibold,
                  color: theme.colors.ink,
                }}
              >
                {t(`club.settings.settlement.preset.${id}.title`)}
              </Text>
              <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
                {t(`club.settings.settlement.preset.${id}.desc`)}
              </Text>
              <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
                {t(`club.settings.settlement.preset.${id}.flow`)}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {preset ? (
        <View style={{ gap: theme.space[3] }}>
          <Text style={{ ...theme.text.label, color: theme.colors.ink }}>
            {t('club.settings.settlement.details')}
          </Text>
          {preset === 'golf_monthly' ? (
            <>
              <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
                {t('club.settings.settlement.fields.prepaidAmount')}
              </Text>
              <TextInput
                editable={editable && !busy}
                keyboardType="number-pad"
                value={String(config.prepaidAmount ?? 0)}
                onChangeText={(text) => {
                  const n = Number.parseInt(text.replace(/[^\d]/g, ''), 10);
                  patchLocal({
                    settlement_preset_config: {
                      ...config,
                      prepaidAmount: Number.isFinite(n) ? n : 0,
                    },
                  });
                }}
                accessibilityLabel={t('club.settings.settlement.fields.prepaidAmount')}
                style={inputStyle}
              />
              <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
                {t('club.settings.settlement.fields.balancePolicy')}
              </Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}>
                {(['to_dues', 'refund', 'extra_charge'] as const).map((p) => (
                  <Chip
                    key={p}
                    label={t(`settlement.prepaid.${p}`)}
                    selected={(config.prepaidBalancePolicy ?? 'to_dues') === p}
                    disabled={!editable || busy}
                    onPress={() =>
                      patchLocal({
                        settlement_preset_config: { ...config, prepaidBalancePolicy: p },
                      })
                    }
                    accessibilityLabel={t(`settlement.prepaid.${p}`)}
                  />
                ))}
              </View>
            </>
          ) : null}
          {preset === 'flat_cash' ? (
            <>
              <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
                {t('club.settings.settlement.fields.flatAmount')}
              </Text>
              <TextInput
                editable={editable && !busy}
                keyboardType="number-pad"
                value={String(config.flatAmount ?? 0)}
                onChangeText={(text) => {
                  const n = Number.parseInt(text.replace(/[^\d]/g, ''), 10);
                  patchLocal({
                    settlement_preset_config: {
                      ...config,
                      flatAmount: Number.isFinite(n) ? n : 0,
                    },
                  });
                }}
                accessibilityLabel={t('club.settings.settlement.fields.flatAmount')}
                style={inputStyle}
              />
            </>
          ) : null}
          <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
            {t('club.settings.settlement.fields.defaultMethod')}
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}>
            {(['transfer', 'cash'] as const).map((m) => (
              <Chip
                key={m}
                label={t(`settlement.prepaid.collect.method.${m}`)}
                selected={(config.defaultMethod ?? (preset === 'flat_cash' || preset === 'self_pay' ? 'cash' : 'transfer')) === m}
                disabled={!editable || busy}
                onPress={() =>
                  patchLocal({
                    settlement_preset_config: { ...config, defaultMethod: m },
                  })
                }
                accessibilityLabel={t(`settlement.prepaid.collect.method.${m}`)}
              />
            ))}
          </View>
          {editable ? (
            <Button
              label={t('club.settings.settlement.saveDetails')}
              disabled={busy}
              onPress={saveDetails}
              accessibilityLabel={t('club.settings.settlement.saveDetails')}
            />
          ) : null}
        </View>
      ) : null}

      <View style={{ gap: theme.space[3] }}>
        <Text accessibilityRole="header" style={{ ...theme.text.heading, color: theme.colors.ink }}>
          {t('club.settings.settlement.lateCancelSection')}
        </Text>
        <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
          {t('club.settings.settlement.lateCancelHint')}
        </Text>
        <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
          {t('club.settings.settlement.fields.deadlineDays')}
        </Text>
        <TextInput
          editable={editable && !busy}
          keyboardType="number-pad"
          value={value.cancel_deadline_days == null ? '' : String(value.cancel_deadline_days)}
          onChangeText={(text) => {
            const raw = text.replace(/[^\d]/g, '');
            if (raw === '') {
              patchLocal({ cancel_deadline_days: null });
              return;
            }
            const n = Number.parseInt(raw, 10);
            patchLocal({ cancel_deadline_days: Number.isFinite(n) ? n : null });
          }}
          placeholder="3"
          placeholderTextColor={theme.colors.inkMuted}
          accessibilityLabel={t('club.settings.settlement.fields.deadlineDays')}
          style={inputStyle}
        />
        <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
          {t('club.settings.settlement.fields.policy')}
        </Text>
        <View style={{ gap: theme.space[2] }}>
          {(
            [
              'full_charge',
              'percent_charge',
              'substitute_first',
            ] as const satisfies readonly LateCancelPolicy[]
          ).map((policy) => (
            <Chip
              key={policy}
              label={t(`club.settings.settlement.lateCancel.policy.${policy}`)}
              selected={value.late_cancel_policy === policy}
              disabled={!editable || busy}
              onPress={() => patchLocal({ late_cancel_policy: policy })}
              accessibilityLabel={t(`club.settings.settlement.lateCancel.policy.${policy}`)}
            />
          ))}
        </View>
        {value.late_cancel_policy === 'percent_charge' ? (
          <>
            <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
              {t('club.settings.settlement.fields.percent')}
            </Text>
            <TextInput
              editable={editable && !busy}
              keyboardType="number-pad"
              value={value.late_cancel_percent == null ? '' : String(value.late_cancel_percent)}
              onChangeText={(text) => {
                const raw = text.replace(/[^\d]/g, '');
                if (raw === '') {
                  patchLocal({ late_cancel_percent: null });
                  return;
                }
                const n = Number.parseInt(raw, 10);
                patchLocal({ late_cancel_percent: Number.isFinite(n) ? n : null });
              }}
              accessibilityLabel={t('club.settings.settlement.fields.percent')}
              style={inputStyle}
            />
          </>
        ) : null}
        {previewKey ? (
          <Banner tone="info" message={t(previewKey)} />
        ) : null}
        {editable ? (
          <Button
            label={t('club.settings.settlement.saveLateCancel')}
            disabled={busy}
            onPress={saveDetails}
            accessibilityLabel={t('club.settings.settlement.saveLateCancel')}
          />
        ) : null}
      </View>
    </View>
  );
}

export function settlementClubSummary(
  row: ClubSettlementSettingsRow | null,
  t: (key: string, opts?: object) => string,
): string | undefined {
  if (!row) return undefined;
  const preset = row.settlement_preset
    ? t(`club.settings.settlement.preset.${row.settlement_preset}.title`)
    : t('club.settings.settlement.preset.none');
  if (row.cancel_deadline_days == null || row.late_cancel_policy == null) return preset;
  return t('club.settings.settlement.menuSummary', {
    preset,
    days: row.cancel_deadline_days,
  });
}
