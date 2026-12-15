import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ThemeProvider } from '../../../ui/theme';
import type { PrepaidPaymentLine } from '../api';
import { PrepaidCollectionPanel } from '../components/PrepaidCollectionPanel';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) => {
      if (key.endsWith('.none')) return '미송금';
      if (key.endsWith('.claimed')) return '확인 대기';
      if (key.endsWith('.confirmed')) return '확인됨';
      if (key.includes('cashBatch')) return `현금 받음 ${opts?.count}명`;
      if (key.includes('selectCash')) return `${opts?.name} 현금 선택`;
      if (key.includes('confirmAction')) return '입금 확인';
      if (key.includes('confirm') && opts?.name) return `${opts.name} 입금 확인`;
      if (key.includes('amountLine')) return `${opts?.amount}원`;
      if (key.includes('sums')) {
        return `이체 ${opts?.transfer}원 · 현금 ${opts?.cash}원 · 미확인 ${opts?.pending}원`;
      }
      const map: Record<string, string> = {
        'settlement.prepaid.collect.title': '선입금 수금',
        'settlement.prepaid.collect.remind': '미입금자에게 알림',
        'settlement.prepaid.collect.empty': '없어요',
        'settlement.prepaid.collect.kakaoAccount': '계좌',
        'settlement.prepaid.collect.filter.all': '전체',
        'settlement.prepaid.collect.filter.none': '미송금',
        'settlement.prepaid.collect.filter.claimed': '확인 대기',
        'settlement.prepaid.collect.filter.confirmed': '확인됨',
        'settlement.prepaid.collect.filter.transfer': '이체',
        'settlement.prepaid.collect.filter.cash': '현금',
        'settlement.prepaid.collect.filter.refund': '환급 대기',
        'settlement.prepaid.collect.method.transfer': '이체',
        'settlement.prepaid.collect.method.cash': '현금',
        'settlement.prepaid.collect.setMethodTransfer': '이체',
        'settlement.prepaid.collect.setMethodCash': '현금',
      };
      return map[key] ?? key;
    },
  }),
}));

const line = (over: Partial<PrepaidPaymentLine> = {}): PrepaidPaymentLine => ({
  id: 'a0000000-0000-4000-8000-000000000001',
  user_id: 'b0000000-0000-4000-8000-000000000001',
  name: '민수',
  amount: 50000,
  method: 'transfer',
  status: 'none',
  refund_status: 'none',
  ...over,
});

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

describe('PrepaidCollectionPanel (CLU-186 PR2)', () => {
  it('상태·합계를 보여 주고 현금 일괄을 고른다', async () => {
    const onCash = jest.fn();
    const { getByText, getByLabelText } = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <ThemeProvider>
          <PrepaidCollectionPanel
            lines={[line()]}
            sums={{ transfer_confirmed: 0, cash_confirmed: 0, pending: 50000 }}
            busy={false}
            onConfirm={jest.fn()}
            onUnconfirm={jest.fn()}
            onRemind={jest.fn()}
            onConfirmCash={onCash}
            onSetMethod={jest.fn()}
            onMarkRefunded={jest.fn()}
          />
        </ThemeProvider>
      </SafeAreaProvider>,
    );
    expect(getByText(/이체 0원 · 현금 0원/)).toBeTruthy();
    expect(getByLabelText('민수 입금 확인')).toBeTruthy();
    fireEvent.press(getByLabelText('민수 현금 선택'));
    await waitFor(() => expect(getByLabelText('현금 받음 1명')).toBeTruthy());
    fireEvent.press(getByLabelText('현금 받음 1명'));
    expect(onCash).toHaveBeenCalledWith(['b0000000-0000-4000-8000-000000000001']);
  });
});
