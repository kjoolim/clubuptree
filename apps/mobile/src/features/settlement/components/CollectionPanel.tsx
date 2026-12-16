import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, TextInput, View } from 'react-native';

import { Badge } from '../../../ui/Badge';
import { Banner } from '../../../ui/Banner';
import { BottomSheet } from '../../../ui/BottomSheet';
import { Button } from '../../../ui/Button';
import { Chip } from '../../../ui/Chip';
import { useTheme } from '../../../ui/theme';
import { fontFamily, tabularNums } from '../../../ui/tokens';
import { formatAmountComma } from '../amountFormat';
import type { SettlementLine } from '../api';

type Filter = 'all' | 'none' | 'claimed' | 'confirmed';

type Props = {
  lines: SettlementLine[];
  busy: boolean;
  onConfirm: (userId: string) => void;
  onUnconfirm: (userId: string, reason: string) => void;
  onRemind: () => void;
  /** 현금 받음 일괄 (선택). 없으면 선택 UI 숨김 */
  onConfirmCash?: (userIds: string[]) => void;
};

/** CLU-186: 수금자 수금 목록·필터·입금 확인·확인 취소·리마인드 */
export function CollectionPanel({
  lines,
  busy,
  onConfirm,
  onUnconfirm,
  onRemind,
  onConfirmCash,
}: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const [filter, setFilter] = useState<Filter>('all');
  const [unconfirmTarget, setUnconfirmTarget] = useState<SettlementLine | null>(null);
  const [reason, setReason] = useState('');
  const [selected, setSelected] = useState<Record<string, boolean>>({});

  const collectable = useMemo(
    () => lines.filter((l) => l.included && l.amount > 0),
    [lines],
  );

  const filtered = useMemo(() => {
    if (filter === 'all') return collectable;
    return collectable.filter((l) => (l.transfer_status ?? 'none') === filter);
  }, [collectable, filter]);

  const selectedIds = useMemo(
    () =>
      Object.entries(selected)
        .filter(([, v]) => v)
        .map(([id]) => id),
    [selected],
  );

  const hintStyle = { ...theme.text.caption, color: theme.colors.inkMuted } as const;
  const reasonTrimmed = reason.trim();
  const canSubmitUnconfirm = reasonTrimmed.length > 0 && reasonTrimmed.length <= 200;

  function closeUnconfirm() {
    setUnconfirmTarget(null);
    setReason('');
  }

  function submitUnconfirm() {
    if (!unconfirmTarget || !canSubmitUnconfirm) return;
    const userId = unconfirmTarget.user_id;
    const text = reasonTrimmed;
    onUnconfirm(userId, text);
    closeUnconfirm();
  }

  return (
    <View style={{ gap: theme.space[3] }}>
      <Text accessibilityRole="header" style={{ ...theme.text.heading, color: theme.colors.ink }}>
        {t('settlement.collect.title')}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}>
        {(
          [
            ['all', 'settlement.collect.filter.all'],
            ['none', 'settlement.collect.filter.none'],
            ['claimed', 'settlement.collect.filter.claimed'],
            ['confirmed', 'settlement.collect.filter.confirmed'],
          ] as const
        ).map(([key, labelKey]) => (
          <Chip
            key={key}
            label={t(labelKey)}
            selected={filter === key}
            onPress={() => setFilter(key)}
          />
        ))}
      </View>
      <Button
        label={t('settlement.collect.remind')}
        variant="soft"
        disabled={busy}
        onPress={onRemind}
        accessibilityLabel={t('settlement.collect.remind')}
      />
      {onConfirmCash ? (
        <Button
          label={t('settlement.collect.cashBatch', { count: selectedIds.length })}
          disabled={busy || selectedIds.length === 0}
          onPress={() => {
            onConfirmCash(selectedIds);
            setSelected({});
          }}
          accessibilityLabel={t('settlement.collect.cashBatch', { count: selectedIds.length })}
        />
      ) : null}
      {filtered.length === 0 ? (
        <Text style={hintStyle}>{t('settlement.collect.empty')}</Text>
      ) : (
        filtered.map((row) => {
          const status = (row.transfer_status ?? 'none') as 'none' | 'claimed' | 'confirmed';
          const canConfirm = status !== 'confirmed';
          const canUnconfirm = status === 'confirmed';
          const direct = Boolean(row.is_placeholder) && status === 'none';
          const checked = Boolean(selected[row.user_id]);
          return (
            <View
              key={row.user_id}
              style={{
                backgroundColor: theme.colors.surface,
                borderRadius: theme.radius.md,
                borderWidth: 1,
                borderColor: theme.colors.lineSoft,
                padding: theme.space[3],
                gap: theme.space[2],
              }}
            >
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: theme.space[2],
                }}
              >
                {onConfirmCash ? (
                  <Pressable
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked, disabled: !canConfirm }}
                    accessibilityLabel={t('settlement.collect.selectCash', { name: row.name })}
                    disabled={!canConfirm}
                    onPress={() =>
                      setSelected((prev) => ({ ...prev, [row.user_id]: !prev[row.user_id] }))
                    }
                    style={{
                      minWidth: theme.size.touchMin,
                      minHeight: theme.size.touchMin,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Text style={{ ...theme.text.label, color: theme.colors.brandText }}>
                      {checked ? '✓' : '○'}
                    </Text>
                  </Pressable>
                ) : null}
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: theme.space[2],
                    flex: 1,
                  }}
                >
                  <Text
                    numberOfLines={1}
                    style={{
                      ...theme.text.label,
                      fontFamily: fontFamily.semibold,
                      color: theme.colors.ink,
                      flexShrink: 1,
                    }}
                  >
                    {row.name}
                  </Text>
                  {row.is_placeholder ? <Badge label={t('roster.badgeNotJoined')} /> : null}
                  <Badge label={t(`settlement.collect.status.${status}`)} />
                </View>
                <Text style={{ ...theme.text.label, color: theme.colors.ink, ...tabularNums }}>
                  {t('settlement.collect.amountLine', {
                    amount: formatAmountComma(row.amount),
                  })}
                </Text>
              </View>
              {row.delta != null && row.delta !== 0 ? (
                <Text style={hintStyle}>
                  {row.delta > 0
                    ? t('settlement.member.deltaExtra', {
                        amount: formatAmountComma(row.delta),
                      })
                    : t('settlement.member.deltaRefund', {
                        amount: formatAmountComma(Math.abs(row.delta)),
                      })}
                </Text>
              ) : null}
              {canConfirm ? (
                <Button
                  label={
                    direct
                      ? t('settlement.collect.confirmDirectAction')
                      : t('settlement.collect.confirmAction')
                  }
                  variant={direct ? 'secondary' : 'primary'}
                  disabled={busy}
                  onPress={() => onConfirm(row.user_id)}
                  accessibilityLabel={
                    direct
                      ? t('settlement.collect.confirmDirect', { name: row.name })
                      : t('settlement.collect.confirm', { name: row.name })
                  }
                />
              ) : null}
              {canUnconfirm ? (
                <Button
                  label={t('settlement.collect.unconfirmAction')}
                  variant="soft"
                  disabled={busy}
                  onPress={() => {
                    setUnconfirmTarget(row);
                    setReason('');
                  }}
                  accessibilityLabel={t('settlement.collect.unconfirm', { name: row.name })}
                />
              ) : null}
            </View>
          );
        })
      )}
      <Banner tone="info" message={t('settlement.collect.kakaoAccount')} />

      <BottomSheet
        visible={unconfirmTarget != null}
        title={t('settlement.collect.unconfirmTitle')}
        closeLabel={t('settlement.collect.unconfirmClose')}
        onClose={closeUnconfirm}
      >
        <Text style={hintStyle}>
          {unconfirmTarget
            ? t('settlement.collect.unconfirmHint', { name: unconfirmTarget.name })
            : null}
        </Text>
        <TextInput
          value={reason}
          onChangeText={setReason}
          placeholder={t('settlement.collect.unconfirmReasonPlaceholder')}
          placeholderTextColor={theme.colors.inkMuted}
          accessibilityLabel={t('settlement.collect.unconfirmReasonPlaceholder')}
          maxLength={200}
          multiline
          style={{
            ...theme.text.body,
            color: theme.colors.ink,
            borderWidth: 1,
            borderColor: theme.colors.lineSoft,
            borderRadius: theme.radius.md,
            padding: theme.space[3],
            minHeight: 96,
            textAlignVertical: 'top',
          }}
        />
        <Button
          label={t('settlement.collect.unconfirmSubmit')}
          disabled={busy || !canSubmitUnconfirm}
          onPress={submitUnconfirm}
          accessibilityLabel={t('settlement.collect.unconfirmSubmit')}
        />
      </BottomSheet>
    </View>
  );
}
