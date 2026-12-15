import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';

import { BottomSheet } from '../../../ui/BottomSheet';
import { Button } from '../../../ui/Button';
import { useTheme } from '../../../ui/theme';
import { formatAmountComma } from '../amountFormat';
import { lateCancelSheetMessageKey, type LateCancelGateResult } from '../lateCancelGate';

type Needed = Extract<LateCancelGateResult, { needed: true }>;

type Props = {
  visible: boolean;
  gate: Needed | null;
  busy: boolean;
  onClose: () => void;
  /** 불참 확정 (서버가 임박 취소 자동 기록) */
  onConfirmCancel: () => void;
  /** substitute_first: 불참 + 대체 구하기 */
  onRequestSubstitute?: () => void;
};

/** 마감 후 불참 확인 시트 (CLU-186 정산 보완 PR2) */
export function LateCancelConfirmSheet({
  visible,
  gate,
  busy,
  onClose,
  onConfirmCancel,
  onRequestSubstitute,
}: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  if (!gate) return null;

  const kind = lateCancelSheetMessageKey(gate.policy);
  const amount = formatAmountComma(kind === 'percent' ? gate.feeAmount : gate.baseAmount);
  const message =
    kind === 'full'
      ? t('settlement.lateCancel.sheet.full', { amount })
      : kind === 'percent'
        ? t('settlement.lateCancel.sheet.percent', {
            percent: gate.percent ?? 0,
            amount,
          })
        : t('settlement.lateCancel.sheet.substitute', { amount });

  return (
    <BottomSheet
      visible={visible}
      title={t('settlement.lateCancel.sheet.title')}
      closeLabel={t('settlement.lateCancel.sheet.close')}
      onClose={onClose}
    >
      <View style={{ gap: theme.space[3] }}>
        <Text
          style={{ ...theme.text.body, color: theme.colors.ink }}
          accessibilityRole="text"
        >
          {message}
        </Text>
        <Button
          label={t('settlement.lateCancel.sheet.confirm')}
          disabled={busy}
          onPress={onConfirmCancel}
          accessibilityLabel={t('settlement.lateCancel.sheet.confirm')}
        />
        {gate.policy === 'substitute_first' && onRequestSubstitute ? (
          <Button
            label={t('settlement.lateCancel.sheet.requestSubstitute')}
            variant="soft"
            disabled={busy}
            onPress={onRequestSubstitute}
            accessibilityLabel={t('settlement.lateCancel.sheet.requestSubstitute')}
          />
        ) : null}
        <Button
          label={t('settlement.lateCancel.sheet.keepGoing')}
          variant="soft"
          disabled={busy}
          onPress={onClose}
          accessibilityLabel={t('settlement.lateCancel.sheet.keepGoing')}
        />
      </View>
    </BottomSheet>
  );
}
