import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, TextInput, View } from 'react-native';

import { Badge } from '../../../ui/Badge';
import { BottomSheet } from '../../../ui/BottomSheet';
import { Button } from '../../../ui/Button';
import { useTheme } from '../../../ui/theme';
import { fontFamily, tabularNums } from '../../../ui/tokens';
import { formatAmountComma } from '../amountFormat';
import type { LateCancelRow, LateCancelSummary } from '../api';

type Props = {
  summary: LateCancelSummary | null;
  rows: LateCancelRow[];
  nameByUserId: Record<string, string>;
  busy: boolean;
  onAssign: (cancelUserId: string, substituteUserId: string) => void;
  onWaive: (userId: string, reason: string) => void;
  /** 대기·회원 중 고를 후보 */
  substituteCandidates: Array<{ user_id: string; name: string; is_placeholder?: boolean }>;
};

/** 총무: 임박 취소 요약·대체·면제 (CLU-186 PR2) */
export function LateCancelTreasurerPanel({
  summary,
  rows,
  nameByUserId,
  busy,
  onAssign,
  onWaive,
  substituteCandidates,
}: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const [waiveTarget, setWaiveTarget] = useState<LateCancelRow | null>(null);
  const [reason, setReason] = useState('');
  const [assignTarget, setAssignTarget] = useState<LateCancelRow | null>(null);

  const reasonOk = reason.trim().length > 0 && reason.trim().length <= 200;
  const pending = useMemo(
    () => rows.filter((r) => r.status === 'pending_substitute' || r.status === 'open'),
    [rows],
  );

  return (
    <View style={{ gap: theme.space[3] }}>
      <Text accessibilityRole="header" style={{ ...theme.text.heading, color: theme.colors.ink }}>
        {t('settlement.lateCancel.summary.title')}
      </Text>
      {summary ? (
        <Text style={{ ...theme.text.body, color: theme.colors.ink, ...tabularNums }}>
          {t('settlement.lateCancel.summary.line', {
            late: summary.late_cancel,
            sub: summary.substituted,
            pending: summary.pending_substitute,
          })}
        </Text>
      ) : null}
      {pending.length === 0 ? (
        <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
          {t('settlement.lateCancel.summary.empty')}
        </Text>
      ) : (
        pending.map((row) => (
          <View
            key={row.id}
            style={{
              backgroundColor: theme.colors.surface,
              borderRadius: theme.radius.md,
              borderWidth: 1,
              borderColor: theme.colors.lineSoft,
              padding: theme.space[3],
              gap: theme.space[2],
            }}
          >
            <View style={{ flexDirection: 'row', gap: theme.space[2], alignItems: 'center' }}>
              <Text
                style={{
                  ...theme.text.label,
                  fontFamily: fontFamily.semibold,
                  color: theme.colors.ink,
                  flex: 1,
                }}
              >
                {nameByUserId[row.user_id] ?? row.user_id.slice(0, 8)}
              </Text>
              <Badge label={t(`settlement.lateCancel.status.${row.status}`)} />
            </View>
            <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted, ...tabularNums }}>
              {t('settlement.lateCancel.summary.fee', {
                amount: formatAmountComma(row.fee_amount),
              })}
            </Text>
            {row.status === 'pending_substitute' ? (
              <Button
                label={t('settlement.lateCancel.summary.assign')}
                disabled={busy}
                onPress={() => setAssignTarget(row)}
                accessibilityLabel={t('settlement.lateCancel.summary.assign')}
              />
            ) : null}
            <Button
              label={t('settlement.lateCancel.summary.waive')}
              variant="soft"
              disabled={busy}
              onPress={() => {
                setWaiveTarget(row);
                setReason('');
              }}
              accessibilityLabel={t('settlement.lateCancel.summary.waive')}
            />
          </View>
        ))
      )}

      <BottomSheet
        visible={waiveTarget != null}
        title={t('settlement.lateCancel.summary.waiveTitle')}
        closeLabel={t('settlement.lateCancel.summary.close')}
        onClose={() => setWaiveTarget(null)}
      >
        <TextInput
          value={reason}
          onChangeText={setReason}
          placeholder={t('settlement.lateCancel.summary.waiveReason')}
          placeholderTextColor={theme.colors.inkMuted}
          accessibilityLabel={t('settlement.lateCancel.summary.waiveReason')}
          maxLength={200}
          multiline
          style={{
            ...theme.text.body,
            color: theme.colors.ink,
            borderWidth: 1,
            borderColor: theme.colors.lineSoft,
            borderRadius: theme.radius.md,
            padding: theme.space[3],
            minHeight: 80,
            textAlignVertical: 'top',
          }}
        />
        <Button
          label={t('settlement.lateCancel.summary.waiveSubmit')}
          disabled={busy || !reasonOk || !waiveTarget}
          onPress={() => {
            if (!waiveTarget || !reasonOk) return;
            onWaive(waiveTarget.user_id, reason.trim());
            setWaiveTarget(null);
            setReason('');
          }}
          accessibilityLabel={t('settlement.lateCancel.summary.waiveSubmit')}
        />
      </BottomSheet>

      <BottomSheet
        visible={assignTarget != null}
        title={t('settlement.lateCancel.summary.assignTitle')}
        closeLabel={t('settlement.lateCancel.summary.close')}
        onClose={() => setAssignTarget(null)}
      >
        <View style={{ gap: theme.space[2] }}>
          {substituteCandidates.length === 0 ? (
            <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
              {t('settlement.lateCancel.summary.noCandidates')}
            </Text>
          ) : (
            substituteCandidates.map((c) => (
              <View
                key={c.user_id}
                style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[2] }}
              >
                <View style={{ flex: 1 }}>
                  <Button
                    label={c.name}
                    variant="soft"
                    disabled={busy || !assignTarget}
                    onPress={() => {
                      if (!assignTarget) return;
                      onAssign(assignTarget.user_id, c.user_id);
                      setAssignTarget(null);
                    }}
                    accessibilityLabel={
                      c.is_placeholder
                        ? `${t('settlement.lateCancel.summary.pickSubstitute', { name: c.name })}, ${t('roster.badgeNotJoined')}`
                        : t('settlement.lateCancel.summary.pickSubstitute', { name: c.name })
                    }
                  />
                </View>
                {c.is_placeholder ? (
                  <Badge label={t('roster.badgeNotJoined')} variant="warning-soft" />
                ) : null}
              </View>
            ))
          )}
        </View>
      </BottomSheet>
    </View>
  );
}
