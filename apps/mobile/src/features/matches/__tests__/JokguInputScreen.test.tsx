import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { setLocale } from '../../../lib/i18n';
import { ThemeProvider } from '../../../ui/theme';
import { useClubStore } from '../../club/clubStore';
import { JokguInputScreen } from '../screens/JokguInputScreen';

const CLUB = 'c1111111-1111-4111-8111-111111111111';
const EVENT = 'e1111111-1111-4111-8111-111111111111';
const SHEET = 'f1111111-1111-4111-8111-111111111111';
const ME = 'a0000000-0000-4000-8000-000000000001';
const U2 = 'a0000000-0000-4000-8000-000000000002';
const U3 = 'a0000000-0000-4000-8000-000000000003';
const U4 = 'a0000000-0000-4000-8000-000000000004';

const mockReplace = jest.fn();
const mockSubmit = jest.fn();
const mockFindSheet = jest.fn();
const mockRules = jest.fn();
const mockEnqueue = jest.fn();
const mockRemove = jest.fn();
let mockOnline = true;

jest.mock('expo-router', () => ({
  router: {
    replace: (...args: unknown[]) => mockReplace(...args),
    back: jest.fn(),
    canGoBack: () => true,
  },
  useLocalSearchParams: () => ({}),
}));

jest.mock('../api', () => ({
  PERMANENT_MATCH_ERRORS: ['VALIDATION_FAILED', 'FORBIDDEN', 'UNAUTHORIZED'],
  getJokguClubRules: (...args: unknown[]) => mockRules(...args),
  findJokguTeamSheet: (...args: unknown[]) => mockFindSheet(...args),
  listEloRatings: () => Promise.resolve({ [ME]: 1610, [U2]: 1598, [U3]: 1580 }),
  submitJokguMatch: (...args: unknown[]) => mockSubmit(...args),
}));

jest.mock('../../club/membersApi', () => ({
  listClubMembers: () =>
    Promise.resolve([
      { user_id: ME, role: 'owner', level: 5, is_facilitator: false, name: '김운영' },
      { user_id: U2, role: 'member', level: 3, is_facilitator: false, name: '박총무' },
      { user_id: U3, role: 'member', level: 2, is_facilitator: false, name: '이성민' },
      { user_id: U4, role: 'member', level: 2, is_facilitator: false, name: '정태영' },
    ]),
}));

jest.mock('../../sync/appOutbox', () => ({
  OUTBOX_JOKGU_MATCH: 'match.jokgu.submit',
  useAppOutbox: () => ({
    enqueue: (...args: unknown[]) => mockEnqueue(...args),
    outbox: { remove: (...args: unknown[]) => mockRemove(...args) },
  }),
}));

jest.mock('../../../lib/platform', () => ({
  useOnline: () => ({ isOnline: mockOnline, isOffline: !mockOnline }),
}));

jest.mock('../../../lib/auth/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'a0000000-0000-4000-8000-000000000001' } }),
}));

jest.mock('../../../lib/datetime', () => ({
  ...jest.requireActual('../../../lib/datetime'),
  deviceTimeZone: () => 'Asia/Seoul',
}));

async function renderScreen() {
  return await render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <ThemeProvider>
        <JokguInputScreen />
      </ThemeProvider>
    </SafeAreaProvider>,
  );
}

function setRole(role: 'owner' | 'member') {
  useClubStore.setState({
    activeClubId: CLUB,
    clubs: [{ id: CLUB, name: '위시티 족구', sport: 'jokgu', role, level: 1 }],
  });
}

async function press(name: string, times = 1) {
  for (let i = 0; i < times; i += 1) {
    await fireEvent.press(screen.getByRole('button', { name }));
  }
}

const rules15 = {
  rules: { pointsPerSet: 15, setsToWin: 2, deuceCap: 17 },
  playersPerSide: 4,
};

describe('SCR-202 JokguInputScreen (T-034a)', () => {
  beforeAll(async () => {
    await setLocale('ko');
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockOnline = true;
    mockRules.mockResolvedValue(rules15);
    mockFindSheet.mockResolvedValue(null);
    mockEnqueue.mockResolvedValue(undefined);
    mockRemove.mockResolvedValue(undefined);
    mockSubmit.mockResolvedValue('m0000000-0000-4000-8000-000000000001');
    setRole('owner');
  });

  it('상단 [규칙]을 누르면 클럽 세트 규칙 시트가 열린다', async () => {
    mockRules.mockResolvedValue({ rules: { pointsPerSet: 21, setsToWin: 3, deuceCap: null }, playersPerSide: 4 });
    await renderScreen();
    await screen.findByText('누가 뛰었나요?');
    await press('우리 클럽 세트 규칙');
    expect(screen.getByRole('header', { name: '우리 클럽 세트 규칙' })).toBeTruthy();
    expect(screen.getByText('21점')).toBeTruthy();
    expect(screen.getByText('5세트 3선승')).toBeTruthy();
    expect(screen.getByText('듀스는 2점 앞설 때까지')).toBeTruthy();
    expect(screen.getByText('4명')).toBeTruthy();
  });

  it('편성 없이 시작하면 회원을 팀에 넣고 점수를 입력해 저장한다', async () => {
    await renderScreen();
    await screen.findByText('누가 뛰었나요?');
    expect(screen.getByRole('button', { name: '점수 입력하기' })).toBeDisabled();

    await press('김운영 1팀에 넣기');
    await press('박총무 2팀에 넣기');
    await press('점수 입력하기');

    expect(screen.getByText('직접 고른 팀이에요 ·')).toBeTruthy();
    expect(screen.getByText('평균 1,610')).toBeTruthy();
    await press('1팀 점수 더하기', 15);
    await press('2팀 점수 더하기', 15);
    await press('2팀 점수 더하기', 3);
    await press('1팀 점수 더하기', 15);
    expect(screen.getByText('운영진이 기록해서 저장하면 바로 확정돼요')).toBeTruthy();

    await press('1팀 2:1 승리로 저장');
    await waitFor(() =>
      expect(mockReplace).toHaveBeenCalledWith('/match/m0000000-0000-4000-8000-000000000001'),
    );
    const payload = mockSubmit.mock.calls[0][0];
    expect(payload).toMatchObject({
      club_id: CLUB,
      side1: [ME],
      side2: [U2],
      sets: [
        { s1: 15, s2: 0 },
        { s1: 0, s2: 15 },
        { s1: 15, s2: 3 },
      ],
    });
    expect(payload.team_sheet_id).toBeUndefined();
    expect(mockEnqueue).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'match.jokgu.submit',
        idempotencyKey: payload.idempotency_key,
      }),
    );
    expect(mockRemove).toHaveBeenCalledWith(payload.idempotency_key);
  });

  it('오늘 편성이 있으면 바로 점수 단계로 가고, 회원이면 상대팀 확인 요청을 알린다', async () => {
    setRole('member');
    mockFindSheet.mockResolvedValue({
      id: SHEET,
      eventId: EVENT,
      eventTitle: '목요 정기전',
      teamCount: 2,
      teams: { 1: [U3, U4], 2: [ME, U2] },
    });
    await renderScreen();
    await screen.findByText('오늘 편성에서 불러왔어요 ·');
    expect(screen.getByText('평균 1,540')).toBeTruthy();
    expect(screen.getByText('평균 1,604')).toBeTruthy();
    expect(screen.getByText('나')).toBeTruthy();
    expect(
      screen.getByText('우리 클럽 규칙: 세트 15점 · 3세트 2선승 · 듀스는 17점까지'),
    ).toBeTruthy();

    await press('2팀 점수 더하기', 30);
    expect(screen.getByText('저장하면 1팀 회원에게 확인 요청이 가요')).toBeTruthy();
    await press('2팀 2:0 승리로 저장');
    await waitFor(() => expect(mockSubmit).toHaveBeenCalled());
    expect(mockSubmit.mock.calls[0][0]).toMatchObject({
      event_id: EVENT,
      team_sheet_id: SHEET,
      side1: [U3, U4],
      side2: [ME, U2],
    });
  });

  it('클럽 규칙이 바뀌면 같은 점수의 저장 가능 여부가 바뀐다', async () => {
    mockRules.mockResolvedValue({
      rules: { pointsPerSet: 21, setsToWin: 1, deuceCap: null },
      playersPerSide: 4,
    });
    mockFindSheet.mockResolvedValue({
      id: SHEET,
      eventId: EVENT,
      eventTitle: '목요 정기전',
      teamCount: 2,
      teams: { 1: [U3], 2: [ME] },
    });
    await renderScreen();
    await screen.findByText('우리 클럽 규칙: 세트 21점 · 1세트 1선승 · 듀스는 2점 앞설 때까지');
    await press('1팀 점수 더하기', 15);
    expect(screen.getByText('세트가 아직 끝나지 않았어요')).toBeTruthy();
    expect(screen.getByRole('button', { name: '저장' })).toBeDisabled();
    await press('1팀 점수 더하기', 6);
    expect(screen.getByRole('button', { name: '1팀 1:0 승리로 저장' })).toBeEnabled();
  });

  it('오프라인이면 아웃박스에만 넣고 저장해 뒀다고 알린다', async () => {
    mockOnline = false;
    mockFindSheet.mockResolvedValue({
      id: SHEET,
      eventId: EVENT,
      eventTitle: '목요 정기전',
      teamCount: 2,
      teams: { 1: [U3], 2: [ME] },
    });
    await renderScreen();
    await screen.findByText('오늘 편성에서 불러왔어요 ·');
    await press('1팀 점수 더하기', 30);
    await press('1팀 2:0 승리로 저장');
    await screen.findByText('기록을 저장해 뒀어요');
    expect(mockEnqueue).toHaveBeenCalledTimes(1);
    expect(mockSubmit).not.toHaveBeenCalled();
    expect(mockRemove).not.toHaveBeenCalled();
  });

  it('서버가 규칙 위반으로 거절하면 아웃박스에서 빼고 오류를 보여 준다', async () => {
    mockSubmit.mockRejectedValue(
      Object.assign(new Error('VALIDATION_FAILED'), { name: 'VALIDATION_FAILED' }),
    );
    mockFindSheet.mockResolvedValue({
      id: SHEET,
      eventId: EVENT,
      eventTitle: '목요 정기전',
      teamCount: 2,
      teams: { 1: [U3], 2: [ME] },
    });
    await renderScreen();
    await screen.findByText('오늘 편성에서 불러왔어요 ·');
    await press('1팀 점수 더하기', 30);
    await press('1팀 2:0 승리로 저장');
    await screen.findByText('규칙에 맞지 않아 저장하지 못했어요. 세트 점수를 확인해 주세요');
    expect(mockRemove).toHaveBeenCalledTimes(1);
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('바꾸기를 누르면 팀 선택으로 돌아가 편성 팀을 다시 고를 수 있다', async () => {
    mockFindSheet.mockResolvedValue({
      id: SHEET,
      eventId: EVENT,
      eventTitle: '목요 정기전',
      teamCount: 2,
      teams: { 1: [U3, U4], 2: [ME, U2] },
    });
    await renderScreen();
    await screen.findByText('오늘 편성에서 불러왔어요 ·');
    await press('팀 바꾸기');
    await press('편성 2팀 1팀으로');
    await press('편성 1팀 2팀으로');
    await press('점수 입력하기');
    expect(screen.getByText('오늘 편성에서 불러왔어요 ·')).toBeTruthy();
    await press('1팀 점수 더하기', 30);
    await press('1팀 2:0 승리로 저장');
    await waitFor(() => expect(mockSubmit).toHaveBeenCalled());
    expect(mockSubmit.mock.calls[0][0]).toMatchObject({ side1: [ME, U2], side2: [U3, U4] });
  });
});
