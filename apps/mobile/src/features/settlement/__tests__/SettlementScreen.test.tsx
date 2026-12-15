import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ThemeProvider } from '../../../ui/theme';
import { SettlementScreen } from '../screens/SettlementScreen';

const EVENT = 'a1090000-0000-4000-8000-000000000010';
const ITEM = 'a1090000-0000-4000-8000-000000000001';
const USER_A = 'a1090000-0000-4000-8000-000000000002';
const USER_B = 'a1090000-0000-4000-8000-000000000003';

const mockGet = jest.fn();
const mockUpsert = jest.fn();
const mockSave = jest.fn();
const mockConfirm = jest.fn();
const mockMembers = jest.fn();

jest.mock('expo-router', () => {
  const React = require('react');
  return {
    router: { back: jest.fn(), canGoBack: () => true, replace: jest.fn(), push: jest.fn() },
    useFocusEffect: (effect: () => void | (() => void)) => React.useEffect(effect, [effect]),
    useLocalSearchParams: () => ({ id: EVENT, itemId: ITEM }),
  };
});

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, string | number>) => {
      const map: Record<string, string> = {
        'settlement.title': '정산',
        'settlement.back': '뒤로',
        'settlement.config.payer': '누가 냈나요',
        'settlement.payer.treasurer': '총무',
        'settlement.payer.self_pay': '각자 현장 결제',
        'settlement.payer.club_dues': '클럽 회비',
        'settlement.payer.member': '특정 회원',
        'settlement.payer.sponsor': '찬조',
        'settlement.config.selfPayOnly': '각자 현장 결제라 정산이 없어요',
        'settlement.config.subsidy': '지원',
        'settlement.subsidy.none': '지원 없음',
        'settlement.subsidy.dues_full': '회비 전액',
        'settlement.subsidy.dues_per_capita': '회비 1인당',
        'settlement.subsidy.sponsor': '찬조금',
        'settlement.config.split': '나머지 배분',
        'settlement.split.equal': 'N분의 1',
        'settlement.split.tiered': '유형별 요금',
        'settlement.split.manual': '직접 금액',
        'settlement.config.total': '총액',
        'settlement.config.save': '설정 저장',
        'settlement.config.saved': '설정을 저장했어요',
        'settlement.amounts.title': '1인당 금액',
        'settlement.amounts.include': `${opts?.name} 포함`,
        'settlement.amounts.amountOf': `${opts?.name} 금액`,
        'settlement.amounts.lock': `${opts?.name} 금액 고정`,
        'settlement.amounts.unlock': `${opts?.name} 금액 고정 해제`,
        'settlement.amounts.lockAction': '고정',
        'settlement.amounts.unlockAction': '해제',
        'settlement.amounts.locked': '고정',
        'settlement.amounts.save': '금액 저장',
        'settlement.amounts.diffWarn': '차액이 있어요',
        'settlement.confirm.action': '정산 확정',
        'settlement.footer.hint': `총액 ${opts?.total} · 배분 ${opts?.sum} · 차액 ${opts?.diff}`,
        'settlement.remainder.title': '끝전 처리',
        'settlement.remainder.round.none': '반올림 없음',
        'settlement.remainder.round.100': '백 원',
        'settlement.remainder.round.1000': '천 원',
        'settlement.remainder.bearer.treasurer': '총무 부담',
        'settlement.remainder.bearer.club_dues': '회비 부담',
        'settlement.remainder.apply': '끝전 적용 후 저장',
      };
      return map[key] ?? key;
    },
  }),
}));

jest.mock('../../club/clubStore', () => ({
  useClubStore: (sel: (s: { clubs: unknown[]; activeClubId: string }) => unknown) =>
    sel({
      activeClubId: 'c1090000-0000-4000-8000-000000000001',
      clubs: [{ id: 'c1090000-0000-4000-8000-000000000001', role: 'admin' }],
    }),
}));

jest.mock('../../club/membersApi', () => ({
  listClubMembers: (...a: unknown[]) => mockMembers(...a),
}));

jest.mock('../api', () => ({
  getEventItemSettlement: (...a: unknown[]) => mockGet(...a),
  upsertEventItemSettlement: (...a: unknown[]) => mockUpsert(...a),
  saveSettlementLines: (...a: unknown[]) => mockSave(...a),
  confirmEventItemSettlement: (...a: unknown[]) => mockConfirm(...a),
}));

function detail(over: Record<string, unknown> = {}) {
  return {
    item_id: ITEM,
    settlement: {
      item_id: ITEM,
      payer_type: 'treasurer',
      payer_user_id: USER_A,
      subsidy_type: 'none',
      split_type: 'equal',
      total_amount: 30000,
      remainder_round: 'none',
      remainder_bearer: 'treasurer',
      remainder_amount: 0,
      status: 'draft',
      currency: 'KRW',
    },
    lines: [
      {
        user_id: USER_A,
        name: '김운영',
        is_placeholder: false,
        included: true,
        amount: 15000,
        amount_fixed: false,
        tier: 'member',
        guest_count: 0,
      },
      {
        user_id: USER_B,
        name: '정현우',
        is_placeholder: false,
        included: true,
        amount: 15000,
        amount_fixed: false,
        tier: 'member',
        guest_count: 0,
      },
    ],
    is_admin: true,
    is_collector: true,
    ...over,
  };
}

async function renderScreen() {
  return render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <ThemeProvider>
        <SettlementScreen />
      </ThemeProvider>
    </SafeAreaProvider>,
  );
}

describe('SettlementScreen (CLU-186 PR3)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGet.mockResolvedValue(detail());
    mockUpsert.mockResolvedValue(undefined);
    mockSave.mockResolvedValue({ allocated_sum: 30000, difference: 0 });
    mockConfirm.mockResolvedValue(undefined);
    mockMembers.mockResolvedValue([
      { user_id: USER_A, role: 'owner', level: 1, is_facilitator: false, name: '김운영' },
      { user_id: USER_B, role: 'member', level: 1, is_facilitator: false, name: '정현우' },
    ]);
  });

  it('포함을 끄면 재배분되고 고정하면 잠긴다', async () => {
    const ui = await renderScreen();
    expect(await ui.findByText('정산')).toBeTruthy();
    expect(await ui.findByLabelText('정현우 포함')).toBeTruthy();

    fireEvent.press(ui.getByLabelText('정현우 포함'));
    await waitFor(() => {
      expect(ui.getByLabelText('김운영 금액').props.value).toBe('30,000');
    });

    fireEvent.changeText(ui.getByLabelText('김운영 금액'), '10000');
    await waitFor(() => {
      expect(ui.getByText('고정')).toBeTruthy();
      expect(ui.getByLabelText('김운영 금액').props.value).toBe('10,000');
    });
  });

  it('각자 현장 결제면 정산 없음 안내만 보인다', async () => {
    mockGet.mockResolvedValue(
      detail({
        settlement: {
          ...detail().settlement,
          payer_type: 'self_pay',
          total_amount: 0,
        },
        lines: [],
      }),
    );
    const ui = await renderScreen();
    expect(await ui.findByText('각자 현장 결제라 정산이 없어요')).toBeTruthy();
    expect(ui.queryByText('1인당 금액')).toBeNull();
  });
});
