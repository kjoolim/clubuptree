import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';

import { Badge } from '../../../ui/Badge';
import { Banner } from '../../../ui/Banner';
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
  onRemind: () => void;
};

/** CLU-186 PR4: 수금자 수금 목록·필터·입금 확인·리마인드 */
export function CollectionPanel({ lines, busy, onConfirm, onRemind }: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const [filter, setFilter] = useState<Filter>('all');

  const collectable = useMemo(
    () => lines.filter((l) => l.included && l.amount > 0),
    [lines],
  );

  const filtered = useMemo(() => {
    if (filter === 'all') return collectable;
    return collectable.filter((l) => (l.transfer_status ?? 'none') === filter);
  }, [collectable, filter]);

  const hintStyle = { ...theme.text.caption, color: theme.colors.inkMuted } as const;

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
      {filtered.length === 0 ? (
        <Text style={hintStyle}>{t('settlement.collect.empty')}</Text>
      ) : (
        filtered.map((row) => {
          const status = (row.transfer_status ?? 'none') as 'none' | 'claimed' | 'confirmed';
          const canConfirm = status !== 'confirmed';
          const direct = Boolean(row.is_placeholder) && status === 'none';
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
                  {row.is_placeholder ? <Badge label={t('roster.badge')} /> : null}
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
            </View>
          );
        })
      )}
      <Banner tone="info" message={t('settlement.collect.kakaoAccount')} />
    </View>
  );
}
