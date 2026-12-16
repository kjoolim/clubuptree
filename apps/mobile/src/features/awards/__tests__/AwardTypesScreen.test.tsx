import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { setLocale } from '../../../lib/i18n';
import { ThemeProvider } from '../../../ui/theme';
import { useClubStore } from '../../club/clubStore';
import { AwardTypesScreen } from '../screens/AwardTypesScreen';

const CLUB = 'c1111111-1111-4111-8111-111111111111';
const AWARD = 'a1111111-1111-4111-8111-111111111111';

const mockList = jest.fn();
const mockUpsert = jest.fn();
const mockPlatform = jest.fn();
const mockBack = jest.fn();

jest.mock('expo-router', () => ({
  router: { canGoBack: () => true, back: (...args: unknown[]) => mockBack(...args), replace: jest.fn() },
}));

jest.mock('../api', () => ({
  listAwardTypes: (...args: unknown[]) => mockList(...args),
  upsertAwardType: (...args: unknown[]) => mockUpsert(...args),
}));

jest.mock('../../platform/api', () => ({
  isPlatformAdmin: (...args: unknown[]) => mockPlatform(...args),
}));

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
        <AwardTypesScreen />
      </ThemeProvider>
    </SafeAreaProvider>,
  );
}

describe('SCR-436 AwardTypesScreen', () => {
  beforeAll(async () => {
    await setLocale('ko');
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockList.mockResolvedValue([
      {
        id: AWARD,
        club_id: CLUB,
        name: '메달리스트',
        method: 'rank',
        criteria: { metric: 'gross', rank: 1 },
        currency: 'KRW',
        priority: 10,
        group_key: 'main',
        dedupe: { max_per_event: 1 },
        active: true,
      },
    ]);
    mockUpsert.mockResolvedValue(AWARD);
    mockPlatform.mockResolvedValue(false);
  });

  it('뒤로가기와 기준·대상·인원 폼을 보이고 JSON 칸은 숨긴다', async () => {
    setRole('owner');
    await renderScreen();
    expect(screen.getByRole('header', { name: '시상 항목' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '뒤로' })).toBeTruthy();
    expect(await screen.findByRole('button', { name: '메달리스트 넣기' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: '그로스' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: '네트' })).toBeTruthy();
    expect(screen.getByLabelText('대상 순위')).toBeTruthy();
    expect(screen.getByLabelText('같은 대회 인원(개수)')).toBeTruthy();
    expect(screen.getByRole('switch', { name: '기간 안 재수상 막기' })).toBeTruthy();
    expect(screen.getByRole('switch', { name: '같은 묶음에서 하나만' })).toBeTruthy();
    expect(screen.queryByRole('switch', { name: '고급 편집' })).toBeNull();
    expect(screen.queryByLabelText('기준 고급 입력')).toBeNull();
    expect(screen.queryByText('기준 (JSON)')).toBeNull();
    expect(screen.queryByText('중복 방지 (JSON)')).toBeNull();
  });

  it('프리셋 네트 1위를 기존 스키마로 저장한다', async () => {
    setRole('owner');
    await renderScreen();
    await fireEvent.press(await screen.findByRole('button', { name: '네트 1위 넣기' }));
    expect(screen.getByLabelText('시상 이름').props.value).toBe('네트 1위');
    expect(screen.getByLabelText('대상 순위').props.value).toBe('1');
    await fireEvent.press(screen.getByRole('button', { name: '시상 항목 추가' }));
    await waitFor(() => {
      expect(mockUpsert).toHaveBeenCalledWith({
        club_id: CLUB,
        name: '네트 1위',
        method: 'rank',
        priority: 20,
        group_key: 'main',
        criteria: { metric: 'net', rank: 1 },
        dedupe: { max_per_event: 1, group_once_per_event: true },
        active: true,
      });
    });
  });

  it('기록 방식은 기록 종류와 대상을 저장한다', async () => {
    setRole('owner');
    await renderScreen();
    await fireEvent.press(await screen.findByRole('tab', { name: '기록' }));
    await fireEvent.changeText(screen.getByLabelText('시상 이름'), '다버디');
    await fireEvent.changeText(screen.getByLabelText('기록 종류'), 'birdies');
    await fireEvent.press(screen.getByRole('tab', { name: '높은 순' }));
    await fireEvent.press(screen.getByRole('button', { name: '시상 항목 추가' }));
    await waitFor(() => {
      expect(mockUpsert).toHaveBeenCalledWith(
        expect.objectContaining({
          name: '다버디',
          method: 'stat',
          criteria: { stat: 'birdies', order: 'desc' },
          dedupe: { max_per_event: 1 },
        }),
      );
    });
  });

  it('회원은 추가 폼이 없고 JSON도 없다', async () => {
    setRole('member');
    await renderScreen();
    expect(await screen.findByText('메달리스트')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '시상 항목 추가' })).toBeNull();
    expect(screen.queryByLabelText('대상 순위')).toBeNull();
    expect(screen.queryByLabelText('기준 고급 입력')).toBeNull();
  });

  it('플랫폼 관리자만 고급 편집을 켤 수 있다', async () => {
    setRole('owner');
    mockPlatform.mockResolvedValue(true);
    await renderScreen();
    const toggle = await screen.findByRole('switch', { name: '고급 편집' });
    expect(screen.queryByLabelText('기준 고급 입력')).toBeNull();
    await fireEvent.press(toggle);
    expect(screen.getByLabelText('기준 고급 입력')).toBeTruthy();
    expect(screen.getByLabelText('중복 방지 고급 입력')).toBeTruthy();
  });

  it('뒤로가기를 누르면 이전 화면으로 간다', async () => {
    setRole('owner');
    await renderScreen();
    await fireEvent.press(screen.getByRole('button', { name: '뒤로' }));
    expect(mockBack).toHaveBeenCalled();
  });
});
