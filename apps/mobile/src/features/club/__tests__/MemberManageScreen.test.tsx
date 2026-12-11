import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { setLocale } from '../../../lib/i18n';
import { ThemeProvider } from '../../../ui/theme';
import { useClubStore } from '../clubStore';
import { MemberManageScreen } from '../screens/MemberManageScreen';

const CLUB = 'c1111111-1111-4111-8111-111111111111';
const PENDING = 'u3333333-3333-4333-8333-333333333333';
const MEMBER = 'u2222222-2222-4222-8222-222222222222';

const mockListPending = jest.fn();
const mockListMembers = jest.fn();
const mockApprove = jest.fn();
const mockReject = jest.fn();
const mockPush = jest.fn();

jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return {
    router: { push: (...args: unknown[]) => mockPush(...args), canGoBack: () => true, back: jest.fn(), replace: jest.fn() },
    useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]),
  };
});

jest.mock('../membersApi', () => ({
  listPendingMembers: (...args: unknown[]) => mockListPending(...args),
  listClubMembers: (...args: unknown[]) => mockListMembers(...args),
  approveMember: (...args: unknown[]) => mockApprove(...args),
  rejectMember: (...args: unknown[]) => mockReject(...args),
}));

function setRole(role: 'owner' | 'admin' | 'member') {
  useClubStore.setState({
    activeClubId: CLUB,
    clubs: [{ id: CLUB, name: '굿샷', sport: 'golf', role, level: 1 }],
  });
}

async function renderScreen() {
  await render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <ThemeProvider>
        <MemberManageScreen />
      </ThemeProvider>
    </SafeAreaProvider>,
  );
}

describe('SCR-407 MemberManageScreen (T-014a)', () => {
  beforeAll(async () => {
    await setLocale('ko');
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockListPending.mockResolvedValue([
      {
        user_id: PENDING,
        name: '서준호',
        display_name: '서준호',
        join_message: '평일 저녁에 나가고 싶어요',
        requested_at: new Date(Date.now() - 2 * 3_600_000).toISOString(),
      },
    ]);
    mockListMembers.mockResolvedValue([
      {
        user_id: MEMBER,
        role: 'member',
        level: 2,
        is_facilitator: false,
        name: '정현우',
        avatar_path: null,
      },
    ]);
    mockApprove.mockResolvedValue(undefined);
    mockReject.mockResolvedValue(undefined);
  });

  it('대기 카드에서 승인하면 목록을 다시 불러온다', async () => {
    setRole('owner');
    await renderScreen();
    expect(await screen.findByRole('header', { name: '가입 신청 1' })).toBeTruthy();
    expect(screen.getByText('평일 저녁에 나가고 싶어요')).toBeTruthy();
    mockListPending.mockResolvedValueOnce([]);
    await fireEvent.press(screen.getByRole('button', { name: '서준호 승인' }));
    await waitFor(() => expect(mockApprove).toHaveBeenCalledWith(CLUB, PENDING));
    expect(await screen.findByText('가입을 승인했어요')).toBeTruthy();
  });

  it('거절하면 reject RPC를 부른다', async () => {
    setRole('admin');
    await renderScreen();
    await fireEvent.press(await screen.findByRole('button', { name: '서준호 거절' }));
    await waitFor(() => expect(mockReject).toHaveBeenCalledWith(CLUB, PENDING));
  });

  it('회원 줄을 누르면 상세로 간다', async () => {
    setRole('owner');
    await renderScreen();
    await fireEvent.press(await screen.findByRole('button', { name: '정현우 회원 상세' }));
    expect(mockPush).toHaveBeenCalledWith(`/club/members/${MEMBER}`);
  });

  it('일반 회원에게는 권한 없음을 알린다', async () => {
    setRole('member');
    await renderScreen();
    expect(await screen.findByText('운영진만 볼 수 있어요')).toBeTruthy();
    expect(mockListPending).not.toHaveBeenCalled();
  });
});
