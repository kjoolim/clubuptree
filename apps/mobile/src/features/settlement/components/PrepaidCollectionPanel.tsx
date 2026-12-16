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
import type { PaymentMethod, PrepaidPaymentLine } from '../api';

type Filter = 'all' | 'none' | 'claimed' | 'confirmed' | 'transfer' | 'cash' | 'refund';

type Props = {
  lines: PrepaidPaymentLine[];
  sums?: {
    transfer_confirmed?: number;
    cash_confirmed?: number;
    pending?: number;
  } | null;
  busy: boolean;
  onConfirm: (userId: string) => void;
  onUnconfirm: (userId: string, reason: string) => void;
  onRemind: () => void;
  onConfirmCash: (userIds: string[]) => void;
  onSetMethod: (userId: string, method: PaymentMethod) => void;
  onMarkRefunded: (userId: string, amount: number, method: PaymentMethod) => void;
  onUndoRefund?: (userId: string) => void;
};

/** CLU-186 PR2·0112: 선입금 수금·현금 일괄·확인 취소·환급 완료/되돌리기 */
export function PrepaidCollectionPanel({
  lines,
  sums,
  busy,
  onConfirm,
  onUnconfirm,
  onRemind,
  onConfirmCash,
  onSetMethod,
  onMarkRefunded,
  onUndoRefund,
}: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const [filter, setFilter] = useState<Filter>('all');
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [unconfirmTarget, setUnconfirmTarget] = useState<PrepaidPaymentLine | null>(null);
  const [reason, setReason] = useState('');
  const [refundTarget, setRefundTarget] = useState<PrepaidPaymentLine | null>(null);
  const [refundAmountText, setRefundAmountText] = useState('');
  const [refundMethod, setRefundMethod] = useState<PaymentMethod>('transfer');

  const collectable = useMemo(
    () => lines.filter((l) => (l.amount ?? 0) > 0 && l.status != null),
    [lines],
  );

  const filtered = useMemo(() => {
    if (filter === 'all') return collectable;
    if (filter === 'transfer' || filter === 'cash') {
      return collectable.filter((l) => l.method === filter);
    }
    if (filter === 'refund') {
      return collectable.filter((l) => l.refund_status === 'pending');
    }
    return collectable.filter((l) => (l.status ?? 'none') === filter);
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
    onUnconfirm(unconfirmTarget.user_id, reasonTrimmed);
    closeUnconfirm();
  }

  function closeRefund() {
    setRefundTarget(null);
    setRefundAmountText('');
    setRefundMethod('transfer');
  }

  const refundAmount = Number.parseInt(refundAmountText.replace(/[^\d]/g, ''), 10);
  const canSubmitRefund =
    Number.isFinite(refundAmount) && refundAmount > 0 && (refundMethod === 'transfer' || refundMethod === 'cash');

  function openRefund(row: PrepaidPaymentLine) {
    setRefundTarget(row);
    // 잔액 환급(양수)이면 잔액, 아니면 확인 시점 선입금 (CLU-186 0113)
    const defaultAmount =
      row.balance_amount != null && row.balance_amount > 0
        ? row.balance_amount
        : (row.amount_at_claim ?? row.amount);
    setRefundAmountText(String(defaultAmount));
    setRefundMethod(row.method === 'cash' ? 'cash' : 'transfer');
  }

  function submitRefund() {
    if (!refundTarget || !canSubmitRefund) return;
    onMarkRefunded(refundTarget.user_id, refundAmount, refundMethod);
    closeRefund();
  }

  function toggleSelect(userId: string, status: string | null | undefined) {
    if (status === 'confirmed') return;
    setSelected((prev) => ({ ...prev, [userId]: !prev[userId] }));
  }

  return (
    <View style={{ gap: theme.space[3] }}>
      <Text accessibilityRole="header" style={{ ...theme.text.heading, color: theme.colors.ink }}>
        {t('settlement.prepaid.collect.title')}
      </Text>
      {sums ? (
        <Text style={{ ...theme.text.caption, color: theme.colors.ink, ...tabularNums }}>
          {t('settlement.prepaid.collect.sums', {
            transfer: formatAmountComma(sums.transfer_confirmed ?? 0),
            cash: formatAmountComma(sums.cash_confirmed ?? 0),
            pending: formatAmountComma(sums.pending ?? 0),
          })}
        </Text>
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}>
        {(
          [
            ['all', 'settlement.prepaid.collect.filter.all'],
            ['none', 'settlement.prepaid.collect.filter.none'],
            ['claimed', 'settlement.prepaid.collect.filter.claimed'],
            ['confirmed', 'settlement.prepaid.collect.filter.confirmed'],
            ['transfer', 'settlement.prepaid.collect.filter.transfer'],
            ['cash', 'settlement.prepaid.collect.filter.cash'],
            ['refund', 'settlement.prepaid.collect.filter.refund'],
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
        label={t('settlement.prepaid.collect.remind')}
        variant="soft"
        disabled={busy}
        onPress={onRemind}
        accessibilityLabel={t('settlement.prepaid.collect.remind')}
      />
      <Button
        label={t('settlement.prepaid.collect.cashBatch', { count: selectedIds.length })}
        disabled={busy || selectedIds.length === 0}
        onPress={() => {
          onConfirmCash(selectedIds);
          setSelected({});
        }}
        accessibilityLabel={t('settlement.prepaid.collect.cashBatch', {
          count: selectedIds.length,
        })}
      />
      {filtered.length === 0 ? (
        <Text style={hintStyle}>{t('settlement.prepaid.collect.empty')}</Text>
      ) : (
        filtered.map((row) => {
          const status = (row.status ?? 'none') as 'none' | 'claimed' | 'confirmed';
          const canConfirm = status !== 'confirmed';
          const canUnconfirm = status === 'confirmed';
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
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked, disabled: !canConfirm }}
                  accessibilityLabel={t('settlement.prepaid.collect.selectCash', {
                    name: row.name,
                  })}
                  disabled={!canConfirm}
                  onPress={() => toggleSelect(row.user_id, status)}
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
                <View style={{ flex: 1, gap: theme.space[1] }}>
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: theme.space[2],
                      flexWrap: 'wrap',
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
                    {row.is_placeholder ? (
                      <Badge label={t('roster.badgeNotJoined')} variant="warning-soft" />
                    ) : null}
                    <Badge label={t(`settlement.prepaid.collect.status.${status}`)} />
                    {row.method ? (
                      <Badge label={t(`settlement.prepaid.collect.method.${row.method}`)} />
                    ) : null}
                    {row.refund_status === 'pending' ? (
                      <Badge label={t('settlement.prepaid.collect.refundPending')} />
                    ) : null}
                    {row.refund_status === 'refunded' ? (
                      <Badge label={t('settlement.prepaid.collect.refundDone')} />
                    ) : null}
                  </View>
                  <Text style={{ ...theme.text.label, color: theme.colors.ink, ...tabularNums }}>
                    {t('settlement.prepaid.collect.amountLine', {
                      amount: formatAmountComma(row.amount),
                    })}
                  </Text>
                  {row.balance_amount != null && row.balance_amount !== 0 ? (
                    <Text style={hintStyle}>
                      {row.balance_amount > 0
                        ? t('settlement.prepaid.balance.refund', {
                            amount: formatAmountComma(row.balance_amount),
                          })
                        : t('settlement.prepaid.balance.extra', {
                            amount: formatAmountComma(Math.abs(row.balance_amount)),
                          })}
                    </Text>
                  ) : null}
                </View>
              </View>
              {canConfirm ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}>
                  <Button
                    label={t('settlement.prepaid.collect.confirmAction')}
                    disabled={busy}
                    onPress={() => onConfirm(row.user_id)}
                    accessibilityLabel={t('settlement.prepaid.collect.confirm', {
                      name: row.name,
                    })}
                  />
                  <Button
                    label={t('settlement.prepaid.collect.method.transfer')}
                    variant="soft"
                    disabled={busy || row.method === 'transfer'}
                    onPress={() => onSetMethod(row.user_id, 'transfer')}
                    accessibilityLabel={t('settlement.prepaid.collect.setMethodTransfer', {
                      name: row.name,
                    })}
                  />
                  <Button
                    label={t('settlement.prepaid.collect.method.cash')}
                    variant="soft"
                    disabled={busy || row.method === 'cash'}
                    onPress={() => onSetMethod(row.user_id, 'cash')}
                    accessibilityLabel={t('settlement.prepaid.collect.setMethodCash', {
                      name: row.name,
                    })}
                  />
                </View>
              ) : null}
              {canUnconfirm ? (
                <Button
                  label={t('settlement.prepaid.collect.unconfirmAction')}
                  variant="soft"
                  disabled={busy}
                  onPress={() => {
                    setUnconfirmTarget(row);
                    setReason('');
                  }}
                  accessibilityLabel={t('settlement.prepaid.collect.unconfirm', {
                    name: row.name,
                  })}
                />
              ) : null}
              {row.refund_status === 'pending' ? (
                <Button
                  label={t('settlement.prepaid.collect.markRefunded')}
                  variant="soft"
                  disabled={busy}
                  onPress={() => openRefund(row)}
                  accessibilityLabel={t('settlement.prepaid.collect.markRefundedNamed', {
                    name: row.name,
                  })}
                />
              ) : null}
              {row.refund_status === 'refunded' && onUndoRefund ? (
                <Button
                  label={t('settlement.prepaid.collect.undoRefund')}
                  variant="soft"
                  disabled={busy}
                  onPress={() => onUndoRefund(row.user_id)}
                  accessibilityLabel={t('settlement.prepaid.collect.undoRefundNamed', {
                    name: row.name,
                  })}
                />
              ) : null}
            </View>
          );
        })
      )}
      <Banner tone="info" message={t('settlement.prepaid.collect.kakaoAccount')} />

      <BottomSheet
        visible={unconfirmTarget != null}
        title={t('settlement.prepaid.collect.unconfirmTitle')}
        closeLabel={t('settlement.prepaid.collect.unconfirmClose')}
        onClose={closeUnconfirm}
      >
        <Text style={hintStyle}>
          {unconfirmTarget
            ? t('settlement.prepaid.collect.unconfirmHint', { name: unconfirmTarget.name })
            : null}
        </Text>
        <TextInput
          value={reason}
          onChangeText={setReason}
          placeholder={t('settlement.prepaid.collect.unconfirmReasonPlaceholder')}
          placeholderTextColor={theme.colors.inkMuted}
          accessibilityLabel={t('settlement.prepaid.collect.unconfirmReasonPlaceholder')}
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
          label={t('settlement.prepaid.collect.unconfirmSubmit')}
          disabled={busy || !canSubmitUnconfirm}
          onPress={submitUnconfirm}
          accessibilityLabel={t('settlement.prepaid.collect.unconfirmSubmit')}
        />
      </BottomSheet>

      <BottomSheet
        visible={refundTarget != null}
        title={t('settlement.prepaid.collect.refundTitle')}
        closeLabel={t('settlement.prepaid.collect.refundClose')}
        onClose={closeRefund}
      >
        <Text style={hintStyle}>
          {refundTarget
            ? t('settlement.prepaid.collect.refundHint', { name: refundTarget.name })
            : null}
        </Text>
        <TextInput
          value={refundAmountText}
          onChangeText={setRefundAmountText}
          keyboardType="number-pad"
          placeholder={t('settlement.prepaid.collect.refundAmountPlaceholder')}
          placeholderTextColor={theme.colors.inkMuted}
          accessibilityLabel={t('settlement.prepaid.collect.refundAmountPlaceholder')}
          style={{
            ...theme.text.body,
            color: theme.colors.ink,
            borderWidth: 1,
            borderColor: theme.colors.lineSoft,
            borderRadius: theme.radius.md,
            padding: theme.space[3],
            ...tabularNums,
          }}
        />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}>
          <Chip
            label={t('settlement.prepaid.collect.method.transfer')}
            selected={refundMethod === 'transfer'}
            onPress={() => setRefundMethod('transfer')}
            accessibilityLabel={t('settlement.prepaid.collect.method.transfer')}
          />
          <Chip
            label={t('settlement.prepaid.collect.method.cash')}
            selected={refundMethod === 'cash'}
            onPress={() => setRefundMethod('cash')}
            accessibilityLabel={t('settlement.prepaid.collect.method.cash')}
          />
        </View>
        <Button
          label={t('settlement.prepaid.collect.refundSubmit')}
          disabled={busy || !canSubmitRefund}
          onPress={submitRefund}
          accessibilityLabel={t('settlement.prepaid.collect.refundSubmit')}
        />
      </BottomSheet>
    </View>
  );
}
