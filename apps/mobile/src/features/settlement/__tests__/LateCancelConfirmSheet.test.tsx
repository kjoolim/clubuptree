import { fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ThemeProvider } from '../../../ui/theme';
import { LateCancelConfirmSheet } from '../components/LateCancelConfirmSheet';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) => {
      const map: Record<string, string> = {
        'settlement.lateCancel.sheet.title': '지금 취소할까요?',
        'settlement.lateCancel.sheet.close': '닫기',
        'settlement.lateCancel.sheet.full': `지금 취소하면 참가비 ${opts?.amount}원 부담이에요`,
        'settlement.lateCancel.sheet.percent': `지금 취소하면 참가비의 ${opts?.percent}%(${opts?.amount}원)를 부담해요`,
        'settlement.lateCancel.sheet.substitute': `대체 참가자를 구하면 환급되고, 못 구하면 참가비 ${opts?.amount}원을 부담해요`,
        'settlement.lateCancel.sheet.confirm': '불참으로 바꿀게요',
        'settlement.lateCancel.sheet.requestSubstitute': '대체 참가자 구해요',
        'settlement.lateCancel.sheet.keepGoing': '참석 유지',
      };
      return map[key] ?? key;
    },
  }),
}));

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

describe('LateCancelConfirmSheet (CLU-186 PR2)', () => {
  it('full_charge 문구와 확인', async () => {
    const onConfirm = jest.fn();
    const { getByText, getByLabelText } = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <ThemeProvider>
          <LateCancelConfirmSheet
            visible
            gate={{
              needed: true,
              policy: 'full_charge',
              percent: null,
              feeAmount: 50000,
              baseAmount: 50000,
            }}
            busy={false}
            onClose={jest.fn()}
            onConfirmCancel={onConfirm}
          />
        </ThemeProvider>
      </SafeAreaProvider>,
    );
    expect(getByText(/참가비 50,000원 부담/)).toBeTruthy();
    fireEvent.press(getByLabelText('불참으로 바꿀게요'));
    expect(onConfirm).toHaveBeenCalled();
  });

  it('substitute_first에 대체 구하기 버튼', async () => {
    const onSub = jest.fn();
    const { getByText, getByLabelText } = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <ThemeProvider>
          <LateCancelConfirmSheet
            visible
            gate={{
              needed: true,
              policy: 'substitute_first',
              percent: null,
              feeAmount: 50000,
              baseAmount: 50000,
            }}
            busy={false}
            onClose={jest.fn()}
            onConfirmCancel={jest.fn()}
            onRequestSubstitute={onSub}
          />
        </ThemeProvider>
      </SafeAreaProvider>,
    );
    expect(getByText(/대체 참가자를 구하면/)).toBeTruthy();
    fireEvent.press(getByLabelText('대체 참가자 구해요'));
    expect(onSub).toHaveBeenCalled();
  });
});
