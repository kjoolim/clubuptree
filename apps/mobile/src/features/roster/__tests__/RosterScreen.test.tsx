import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { setLocale } from '../../../lib/i18n';
import { ThemeProvider } from '../../../ui/theme';
import { useClubStore } from '../../club/clubStore';
import { RosterScreen } from '../screens/RosterScreen';

const CLUB = 'c1111111-1111-4111-8111-111111111111';
const ROSTER = 'e5555555-5555-4555-8555-555555555555';
const ROSTER2 = 'e5555555-5555-4555-8555-555555555556';

const mockList = jest.fn();
const mockCreateLink = jest.fn();
const mockRosterAdd = jest.fn();
const mockGetPrivate = jest.fn();
const mockUpdatePrivate = jest.fn();
const mockGetHandicap = jest.fn();
const mockSetHandicap = jest.fn();

jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return {
    router: { canGoBack: () => true, back: jest.fn(), replace: jest.fn() },
    useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]),
    useLocalSearchParams: () => ({}),
  };
});

jest.mock('../../../lib/platform/shareImage', () => ({
  shareText: jest.fn(),
}));

jest.mock('../api', () => ({
  listRosterMembers: (...args: unknown[]) => mockList(...args),
  createRosterLink: (...args: unknown[]) => mockCreateLink(...args),
  rosterAdd: (...args: unknown[]) => mockRosterAdd(...args),
  getMemberPrivate: (...args: unknown[]) => mockGetPrivate(...args),
  updateMemberPrivate: (...args: unknown[]) => mockUpdatePrivate(...args),
}));

jest.mock('../../handicap/api', () => ({
  getMemberFixedHandicap: (...args: unknown[]) => mockGetHandicap(...args),
  setMemberFixedHandicap: (...args: unknown[]) => mockSetHandicap(...args),
  parseHandicapInput: jest.requireActual('../../handicap/api').parseHandicapInput,
}));

const mockShare = jest.requireMock('../../../lib/platform/shareImage').shareText as jest.Mock;

function setRole(role: 'owner' | 'admin' | 'member', sport: 'golf' | 'jokgu' = 'golf') {
  useClubStore.setState({
    activeClubId: CLUB,
    clubs: [{ id: CLUB, name: '위시티 자이 굿샷', sport, role, level: 1 }],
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
        <RosterScreen />
      </ThemeProvider>
    </SafeAreaProvider>,
  );
}

describe('SCR-431 RosterScreen (T-019a · 성별 입력)', () => {
  beforeAll(async () => {
    await setLocale('ko');
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockList.mockResolvedValue([
      {
        user_id: ROSTER,
        name: '권명부',
        birth_year: 1962,
        gender: 'male',
        joined_year: 2010,
      },
      {
        user_id: ROSTER2,
        name: '황명부',
        birth_year: null,
        gender: null,
        joined_year: null,
      },
    ]);
    mockCreateLink.mockResolvedValue({
      id: 'f6666666-6666-4666-8666-666666666666',
      url: '/roster/claim/tok123',
    });
    mockShare.mockResolvedValue('copied');
    mockGetPrivate.mockResolvedValue({ tags: [], gender: null });
    mockUpdatePrivate.mockResolvedValue(undefined);
    mockGetHandicap.mockResolvedValue(null);
    mockSetHandicap.mockResolvedValue(undefined);
    mockRosterAdd.mockResolvedValue([{ user_id: ROSTER }]);
  });

  it('명부 회원 행에서 계정 연결 링크를 만들고 공유한다', async () => {
    setRole('owner');
    await renderScreen();
    expect(await screen.findByRole('header', { name: '명부 회원 2명' })).toBeTruthy();
    expect(screen.getByText('권명부')).toBeTruthy();
    expect(screen.getAllByText('명부').length).toBeGreaterThan(0);
    expect(screen.getByText('1962 · 남 · 2010년 가입')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: '권명부 계정 연결 링크 보내기' }));
    await waitFor(() => expect(mockCreateLink).toHaveBeenCalledWith(CLUB, ROSTER));
    await waitFor(() =>
      expect(mockShare).toHaveBeenCalledWith(
        '위시티 자이 굿샷 계정 연결',
        expect.stringContaining('/roster/claim/tok123'),
      ),
    );
    expect(await screen.findByText('연결 링크를 복사했어요')).toBeTruthy();
  });

  it('회원 행에서 성별을 저장하면 재조회 없이 명부에 바로 반영된다', async () => {
    setRole('owner');
    await renderScreen();
    await screen.findByRole('header', { name: '명부 회원 2명' });
    const listCallsBefore = mockList.mock.calls.length;

    await fireEvent.press(screen.getByRole('button', { name: '황명부 성별·연도 수정' }));
    await waitFor(() => expect(mockGetPrivate).toHaveBeenCalledWith(CLUB, ROSTER2));
    const sheet = screen.getByLabelText('황명부 개인 정보');
    expect(within(sheet).getByRole('header', { name: '기본 정보' })).toBeTruthy();
    await fireEvent.press(within(sheet).getByRole('tab', { name: '남' }));
    await fireEvent.changeText(within(sheet).getByLabelText('출생 연도'), '1965');
    await fireEvent.changeText(within(sheet).getByLabelText('가입 연도'), '2015');
    await fireEvent.press(within(sheet).getByRole('button', { name: '저장' }));

    await waitFor(() =>
      expect(mockUpdatePrivate).toHaveBeenCalledWith(CLUB, ROSTER2, {
        tags: [],
        memo: null,
        gender: 'male',
        birth_year: 1965,
        joined_year: 2015,
      }),
    );
    expect(await screen.findByText('개인 정보를 저장했어요')).toBeTruthy();
    expect(screen.getByText('1965 · 남 · 2015년 가입')).toBeTruthy();
    // 낙관적 갱신: 저장 후 listRosterMembers 재호출 없음
    expect(mockList.mock.calls.length).toBe(listCallsBefore);
  });

  it('저장 실패 시 목록 행을 이전 값으로 되돌린다', async () => {
    mockUpdatePrivate.mockRejectedValueOnce(new Error('fail'));
    setRole('owner');
    await renderScreen();
    await screen.findByRole('header', { name: '명부 회원 2명' });

    await fireEvent.press(screen.getByRole('button', { name: '황명부 성별·연도 수정' }));
    await waitFor(() => expect(mockGetPrivate).toHaveBeenCalledWith(CLUB, ROSTER2));
    const sheet = screen.getByLabelText('황명부 개인 정보');
    await fireEvent.press(within(sheet).getByRole('tab', { name: '여' }));
    await fireEvent.press(within(sheet).getByRole('button', { name: '저장' }));

    expect(await within(sheet).findByText('개인 정보를 저장하지 못했어요')).toBeTruthy();
    const hwangRow = screen.getByLabelText('명부 회원 황명부');
    expect(within(hwangRow).queryByText('여')).toBeNull();
    expect(screen.getByText('1962 · 남 · 2010년 가입')).toBeTruthy();
  });

  it('한 명 추가 시 성별을 함께 보낸다', async () => {
    setRole('admin');
    await renderScreen();
    await screen.findByRole('header', { name: '명부 회원 2명' });
    await fireEvent.changeText(screen.getByLabelText('이름'), '신규명부');
    const addGender = screen.getByLabelText('성별');
    await fireEvent.press(within(addGender).getByRole('tab', { name: '남' }));
    await fireEvent.press(screen.getByRole('button', { name: '한 명 추가' }));
    await waitFor(() =>
      expect(mockRosterAdd).toHaveBeenCalledWith(CLUB, [
        { display_name: '신규명부', gender: 'male' },
      ]),
    );
  });

  it('성별 미입력만 보기 필터를 켠다', async () => {
    setRole('owner');
    await renderScreen();
    await screen.findByRole('header', { name: '명부 회원 2명' });
    await fireEvent.press(screen.getByRole('button', { name: '성별 미입력만 보기' }));
    expect(await screen.findByRole('header', { name: '명부 회원 1명' })).toBeTruthy();
    expect(screen.getByText('황명부')).toBeTruthy();
    expect(screen.queryByText('권명부')).toBeNull();
  });

  it('일반 회원에게는 권한 없음을 알린다', async () => {
    setRole('member');
    await renderScreen();
    expect(await screen.findByText('명부 회원은 운영진만 관리할 수 있어요')).toBeTruthy();
    expect(mockList).not.toHaveBeenCalled();
  });

  it('골프 클럽 편집 시트에 핸디를 넣고 저장한다 (CLU-174)', async () => {
    setRole('owner', 'golf');
    await renderScreen();
    await screen.findByRole('header', { name: '명부 회원 2명' });

    await fireEvent.press(screen.getByRole('button', { name: '황명부 성별·연도 수정' }));
    await waitFor(() => expect(mockGetPrivate).toHaveBeenCalledWith(CLUB, ROSTER2));
    await waitFor(() => expect(mockGetHandicap).toHaveBeenCalledWith(CLUB, ROSTER2));
    const sheet = screen.getByLabelText('황명부 개인 정보');
    expect(within(sheet).getByRole('header', { name: '핸디 입력' })).toBeTruthy();
    await fireEvent.changeText(within(sheet).getByLabelText('핸디'), '12.5');
    await fireEvent.press(within(sheet).getByRole('button', { name: '저장' }));

    await waitFor(() => expect(mockUpdatePrivate).toHaveBeenCalled());
    await waitFor(() => expect(mockSetHandicap).toHaveBeenCalledWith(CLUB, ROSTER2, 12.5));
    expect(await screen.findByText('개인 정보를 저장했어요')).toBeTruthy();
  });

  it('골프가 아니면 핸디 입력이 없다', async () => {
    setRole('owner', 'jokgu');
    await renderScreen();
    await screen.findByRole('header', { name: '명부 회원 2명' });

    await fireEvent.press(screen.getByRole('button', { name: '황명부 성별·연도 수정' }));
    await waitFor(() => expect(mockGetPrivate).toHaveBeenCalledWith(CLUB, ROSTER2));
    const sheet = screen.getByLabelText('황명부 개인 정보');
    expect(within(sheet).queryByRole('header', { name: '핸디 입력' })).toBeNull();
    expect(within(sheet).queryByLabelText('핸디')).toBeNull();
    expect(mockGetHandicap).not.toHaveBeenCalled();
    await fireEvent.press(within(sheet).getByRole('button', { name: '저장' }));
    await waitFor(() => expect(mockUpdatePrivate).toHaveBeenCalled());
    expect(mockSetHandicap).not.toHaveBeenCalled();
  });
});
