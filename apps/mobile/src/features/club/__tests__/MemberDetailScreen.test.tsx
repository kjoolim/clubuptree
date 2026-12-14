import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { setLocale } from '../../../lib/i18n';
import { ThemeProvider } from '../../../ui/theme';
import { useClubStore } from '../clubStore';
import { MemberDetailScreen } from '../screens/MemberDetailScreen';

const CLUB = 'c1111111-1111-4111-8111-111111111111';
const ME = 'u1111111-1111-4111-8111-111111111111';
const TARGET = 'u2222222-2222-4222-8222-222222222222';

const mockListMembers = jest.fn();
const mockSetRole = jest.fn();
const mockSetName = jest.fn();
const mockRemove = jest.fn();
const mockGetPrivate = jest.fn();
const mockUpdatePrivate = jest.fn();

jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ userId: TARGET }),
  router: { canGoBack: () => true, back: jest.fn(), replace: jest.fn() },
}));

jest.mock('../../../lib/auth/AuthContext', () => ({
  useAuth: () => ({ user: { id: ME } }),
}));

jest.mock('../membersApi', () => ({
  listClubMembers: (...args: unknown[]) => mockListMembers(...args),
  setMemberRole: (...args: unknown[]) => mockSetRole(...args),
}));

jest.mock('../useMemberName', () => ({
  setDisplayName: (...args: unknown[]) => mockSetName(...args),
}));

jest.mock('../membershipApi', () => ({
  removeMember: (...args: unknown[]) => mockRemove(...args),
}));

jest.mock('../../roster/api', () => ({
  getMemberPrivate: (...args: unknown[]) => mockGetPrivate(...args),
  updateMemberPrivate: (...args: unknown[]) => mockUpdatePrivate(...args),
}));

jest.mock('../../handicap/api', () => ({
  getMemberFixedHandicap: jest.fn().mockResolvedValue(null),
  setMemberFixedHandicap: jest.fn().mockResolvedValue(undefined),
  parseHandicapInput: jest.requireActual('../../handicap/api').parseHandicapInput,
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
        <MemberDetailScreen />
      </ThemeProvider>
    </SafeAreaProvider>,
  );
  await screen.findByLabelText('표시 이름');
}

describe('SCR-427 MemberDetailScreen (T-017a)', () => {
  beforeAll(async () => {
    await setLocale('ko');
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockListMembers.mockResolvedValue([
      {
        user_id: TARGET,
        role: 'member',
        level: 3,
        is_facilitator: false,
        name: '정현우',
        avatar_path: null,
      },
    ]);
    mockSetName.mockResolvedValue(undefined);
    mockSetRole.mockResolvedValue(undefined);
    mockRemove.mockResolvedValue(undefined);
    mockGetPrivate.mockResolvedValue({ tags: [] });
    mockUpdatePrivate.mockResolvedValue(undefined);
  });

  it('표시 이름을 저장한다', async () => {
    setRole('admin');
    await renderScreen();
    await fireEvent.changeText(screen.getByLabelText('표시 이름'), '정현우(A동)');
    await fireEvent.press(screen.getByRole('button', { name: '표시 이름 저장' }));
    await waitFor(() => expect(mockSetName).toHaveBeenCalledWith(CLUB, TARGET, '정현우(A동)'));
    expect(await screen.findByText('표시 이름을 저장했어요')).toBeTruthy();
  });

  it('Owner는 운영진으로 바꿀 수 있다', async () => {
    setRole('owner');
    await renderScreen();
    await fireEvent.press(screen.getByRole('button', { name: '운영진으로 바꾸기' }));
    await waitFor(() => expect(mockSetRole).toHaveBeenCalledWith(CLUB, TARGET, 'admin'));
  });

  it('사유를 적고 재가입 차단을 켠 뒤 내보낸다', async () => {
    setRole('admin');
    await renderScreen();
    await fireEvent.changeText(screen.getByLabelText('내보내는 이유'), '무단 결석');
    await fireEvent.press(screen.getByRole('checkbox', { name: '다시 가입하지 못하게 해요' }));
    await fireEvent.press(screen.getByRole('button', { name: '정현우 내보내기' }));
    await waitFor(() =>
      expect(mockRemove).toHaveBeenCalledWith(CLUB, TARGET, '무단 결석', true),
    );
    expect(await screen.findByText('클럽에서 내보냈어요')).toBeTruthy();
  });

  it('성별·연도 시트에서 개인 정보를 저장한다', async () => {
    setRole('admin');
    await renderScreen();
    await fireEvent.press(screen.getByRole('button', { name: '정현우 성별·연도 수정' }));
    await fireEvent.press(screen.getByRole('tab', { name: '남' }));
    await fireEvent.changeText(screen.getByLabelText('출생 연도'), '1990');
    await fireEvent.press(screen.getByRole('button', { name: '저장' }));
    await waitFor(() =>
      expect(mockUpdatePrivate).toHaveBeenCalledWith(CLUB, TARGET, {
        tags: [],
        memo: null,
        gender: 'male',
        birth_year: 1990,
      }),
    );
    expect(await screen.findByText('개인 정보를 저장했어요')).toBeTruthy();
    expect(screen.getByText('1990 · 남')).toBeTruthy();
  });
});
