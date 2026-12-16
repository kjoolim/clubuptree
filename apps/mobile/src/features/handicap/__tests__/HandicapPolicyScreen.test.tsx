import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { setLocale } from '../../../lib/i18n';
import { ThemeProvider } from '../../../ui/theme';
import { useClubStore } from '../../club/clubStore';
import { HandicapPolicyScreen } from '../screens/HandicapPolicyScreen';

const CLUB = 'c1111111-1111-4111-8111-111111111111';
const POLICY = 'p1111111-1111-4111-8111-111111111111';

const mockList = jest.fn();
const mockUpsert = jest.fn();
const mockPlatform = jest.fn();
const mockBack = jest.fn();

jest.mock('expo-router', () => ({
  router: { canGoBack: () => true, back: (...args: unknown[]) => mockBack(...args), replace: jest.fn() },
}));

jest.mock('../api', () => ({
  listHandicapPolicies: (...args: unknown[]) => mockList(...args),
  upsertHandicapPolicy: (...args: unknown[]) => mockUpsert(...args),
}));

jest.mock('../../platform/api', () => ({
  isPlatformAdmin: (...args: unknown[]) => mockPlatform(...args),
}));

const policy = {
  id: POLICY,
  club_id: CLUB,
  name: '월례회 기본',
  base: 'club_screen' as const,
  rules: [
    { id: 'r60', label: '60세 이상', when: { age_gte: 60 }, adjust: { op: 'add', value: 2 } },
    { id: 'rf', label: '여성', when: { gender: 'female' }, adjust: { op: 'add', value: 5 } },
  ],
  combine: 'sum' as const,
  min_value: 0,
  max_value: 36,
  rounding: 'round' as const,
  age_basis: 'year_end' as const,
  is_default: true,
};

function setRole(role: 'owner' | 'member') {
  useClubStore.setState({
    activeClubId: CLUB,
    clubs: [{ id: CLUB, name: '굿샷', sport: 'golf', role, level: 1 }],
  });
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
        <HandicapPolicyScreen />
      </ThemeProvider>
    </SafeAreaProvider>,
  );
}

describe('SCR-435 HandicapPolicyScreen', () => {
  beforeAll(async () => {
    await setLocale('ko');
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockList.mockResolvedValue([policy]);
    mockUpsert.mockResolvedValue(POLICY);
    mockPlatform.mockResolvedValue(false);
  });

  it('뒤로가기와 일반 규칙 폼을 보이고 JSON 칸은 숨긴다', async () => {
    setRole('owner');
    await renderScreen();
    expect(screen.getByRole('header', { name: '핸디 정책' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '뒤로' })).toBeTruthy();
    expect(await screen.findByRole('header', { name: '조건별 규칙' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '60세 이상 규칙 넣기' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '규칙 추가' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '저장' })).toBeTruthy();
    expect(screen.queryByRole('switch', { name: '고급 편집' })).toBeNull();
    expect(screen.queryByLabelText('규칙 고급 입력')).toBeNull();
    expect(screen.queryByText('규칙 (JSON)')).toBeNull();
  });

  it('규칙을 추가·삭제하고 기존 스키마로 저장한다', async () => {
    setRole('owner');
    await renderScreen();
    await screen.findByRole('button', { name: '규칙 추가' });
    await fireEvent.press(screen.getByRole('button', { name: '규칙 추가' }));
    await fireEvent.changeText(screen.getByLabelText('규칙 3 이름'), '70세 이상');
    await fireEvent.changeText(screen.getByLabelText('규칙 3 나이 이상'), '70');
    await fireEvent.changeText(screen.getByLabelText('규칙 3 타수'), '4');
    await fireEvent.press(screen.getByRole('button', { name: '규칙 1 삭제' }));
    await fireEvent.press(screen.getByRole('button', { name: '저장' }));
    await waitFor(() => {
      expect(mockUpsert).toHaveBeenCalledWith({
        club_id: CLUB,
        id: POLICY,
        name: '월례회 기본',
        base: 'club_screen',
        combine: 'sum',
        min_value: 0,
        max_value: 36,
        rounding: 'round',
        age_basis: 'year_end',
        rules: [
          { id: 'rf', label: '여성', when: { gender: 'female' }, adjust: { op: 'add', value: 5 } },
          { id: 'r3', label: '70세 이상', when: { age_gte: 70 }, adjust: { op: 'add', value: 4 } },
        ],
        is_default: true,
      });
    });
  });

  it('프리셋을 넣으면 해당 규칙 행이 생긴다', async () => {
    setRole('owner');
    await renderScreen();
    await fireEvent.press(await screen.findByRole('button', { name: '신입 규칙 넣기' }));
    expect(screen.getByLabelText('규칙 3 이름').props.value).toBe('신입');
    expect(screen.getByLabelText('규칙 3 회원 태그').props.value).toBe('신입');
    expect(screen.getByRole('tab', { name: '규칙 3 핸디를 이 값으로' })).toBeTruthy();
  });

  it('회원은 저장 버튼이 없고 JSON도 없다', async () => {
    setRole('member');
    await renderScreen();
    expect(await screen.findByRole('header', { name: '조건별 규칙' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: '저장' })).toBeNull();
    expect(screen.queryByRole('button', { name: '규칙 추가' })).toBeNull();
    expect(screen.queryByLabelText('규칙 고급 입력')).toBeNull();
  });

  it('플랫폼 관리자만 고급 편집을 켤 수 있다', async () => {
    setRole('owner');
    mockPlatform.mockResolvedValue(true);
    await renderScreen();
    const toggle = await screen.findByRole('switch', { name: '고급 편집' });
    expect(screen.queryByLabelText('규칙 고급 입력')).toBeNull();
    await fireEvent.press(toggle);
    expect(screen.getByLabelText('규칙 고급 입력')).toBeTruthy();
  });

  it('뒤로가기를 누르면 이전 화면으로 간다', async () => {
    setRole('owner');
    await renderScreen();
    await fireEvent.press(screen.getByRole('button', { name: '뒤로' }));
    expect(mockBack).toHaveBeenCalled();
  });
});
