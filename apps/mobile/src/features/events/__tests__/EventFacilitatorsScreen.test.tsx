import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { setLocale } from '../../../lib/i18n';
import { ThemeProvider } from '../../../ui/theme';
import { useClubStore } from '../../club/clubStore';
import { EventFacilitatorsScreen } from '../screens/EventFacilitatorsScreen';

const CLUB = 'c1111111-1111-4111-8111-111111111111';
const EVENT = 'e1111111-1111-4111-8111-111111111111';
const HYUN = 'a0000000-0000-4000-8000-000000000001';
const PARK = 'a0000000-0000-4000-8000-000000000002';
const ROSTER = 'a0000000-0000-4000-8000-000000000099';

const mockGetForEdit = jest.fn();
const mockUpsert = jest.fn();
const mockListMembers = jest.fn();
const mockListRoster = jest.fn();
const mockCreateLink = jest.fn();
const mockShareText = jest.fn();
const mockBack = jest.fn();
const mockReplace = jest.fn();
let mockCanGoBack = true;

jest.mock('expo-router', () => ({
  useRouter: () => ({
    back: mockBack,
    replace: mockReplace,
    canGoBack: () => mockCanGoBack,
    push: jest.fn(),
  }),
  useLocalSearchParams: () => ({ id: EVENT }),
}));

jest.mock('../api', () => ({
  getEventForEdit: (...args: unknown[]) => mockGetForEdit(...args),
  upsertEvent: (...args: unknown[]) => mockUpsert(...args),
}));

jest.mock('../../club/membersApi', () => ({
  listClubMembers: (...args: unknown[]) => mockListMembers(...args),
}));

jest.mock('../../roster/api', () => ({
  listRosterMembers: (...args: unknown[]) => mockListRoster(...args),
  createRosterLink: (...args: unknown[]) => mockCreateLink(...args),
}));

jest.mock('../../../lib/platform/shareImage', () => ({
  shareText: (...args: unknown[]) => mockShareText(...args),
}));

jest.mock('../../../lib/env', () => ({
  getSiteUrl: () => 'https://app.test',
}));

jest.mock('../../../lib/datetime', () => ({
  ...jest.requireActual('../../../lib/datetime'),
  deviceTimeZone: () => 'Asia/Seoul',
}));

function editable(over: Record<string, unknown> = {}) {
  return {
    id: EVENT,
    club_id: CLUB,
    kind: 'regular' as const,
    title: '목요 정기전',
    starts_at: '2026-12-18T10:00:00.000Z',
    ends_at: null,
    place_id: null,
    place_name: '체육관',
    place_url: null,
    capacity: null,
    rsvp_deadline: null,
    round_kind: null,
    course_name: null,
    tee_time: null,
    series_id: null,
    overridden: [],
    cancelled_at: null,
    facilitator_ids: [] as string[],
    ...over,
  };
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
        <EventFacilitatorsScreen />
      </ThemeProvider>
    </SafeAreaProvider>,
  );
}

describe('EventFacilitatorsScreen (CLU-170 A2·A3 · SCR-102)', () => {
  beforeEach(async () => {
    await setLocale('ko');
    mockCanGoBack = true;
    mockBack.mockReset();
    mockReplace.mockReset();
    mockUpsert.mockReset().mockResolvedValue(EVENT);
    mockGetForEdit.mockReset().mockResolvedValue(editable());
    mockCreateLink.mockReset().mockResolvedValue({ id: 'l1', url: '/r/tok' });
    mockShareText.mockReset().mockResolvedValue('copied');
    mockListMembers.mockReset().mockResolvedValue([
      { user_id: HYUN, role: 'member', level: 2, is_facilitator: false, name: '정현우' },
      { user_id: PARK, role: 'admin', level: 4, is_facilitator: true, name: '박총무' },
      { user_id: ROSTER, role: 'member', level: 1, is_facilitator: false, name: '황명부' },
    ]);
    mockListRoster.mockReset().mockResolvedValue([{ user_id: ROSTER, name: '황명부' }]);
    useClubStore.setState({
      activeClubId: CLUB,
      clubs: [{ id: CLUB, name: '위시티 족구', sport: 'jokgu', role: 'owner', level: 1 }],
    });
  });

  it('회원 칩을 고르고 저장하면 upsert 후 뒤로 간다', async () => {
    await renderScreen();
    expect(await screen.findByRole('header', { name: '진행자 지정' })).toBeTruthy();
    await fireEvent.press(await screen.findByRole('button', { name: '정현우' }));
    expect(screen.getByRole('button', { name: '정현우' }).props.accessibilityState).toMatchObject({
      selected: true,
    });
    await fireEvent.press(screen.getByRole('button', { name: '저장' }));
    await waitFor(() =>
      expect(mockUpsert).toHaveBeenCalledWith(
        expect.objectContaining({ id: EVENT, facilitator_ids: [HYUN] }),
      ),
    );
    expect(mockBack).toHaveBeenCalled();
  });

  it('검색하면 이름에 맞는 회원만 보인다', async () => {
    await renderScreen();
    await screen.findByRole('button', { name: '정현우' });
    fireEvent.changeText(screen.getByLabelText('회원 검색'), '박');
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '박총무' })).toBeTruthy();
      expect(screen.queryByRole('button', { name: '정현우' })).toBeNull();
    });
  });

  it('이미 고른 회원은 검색과 달라도 칩이 남는다', async () => {
    await renderScreen();
    await fireEvent.press(await screen.findByRole('button', { name: '정현우' }));
    fireEvent.changeText(screen.getByLabelText('회원 검색'), '박');
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '정현우' })).toBeTruthy();
      expect(screen.getByRole('button', { name: '박총무' })).toBeTruthy();
    });
  });

  it('명부(앱 미가입)는 회색·선택 불가이고 안내·초대가 있다 (CLU-170 A3)', async () => {
    await renderScreen();
    const rosterChip = await screen.findByRole('button', { name: '황명부, 앱 미가입' });
    expect(rosterChip.props.accessibilityState).toMatchObject({ disabled: true });
    expect(screen.getByText('앱에 가입해야 진행자가 될 수 있어요')).toBeTruthy();
    expect(screen.getByRole('button', { name: '황명부 초대 링크 보내기' })).toBeTruthy();

    await fireEvent.press(rosterChip);
    expect(rosterChip.props.accessibilityState.selected).toBeFalsy();

    await fireEvent.press(screen.getByRole('button', { name: '황명부 초대 링크 보내기' }));
    await waitFor(() => expect(mockCreateLink).toHaveBeenCalledWith(CLUB, ROSTER));
    expect(mockShareText).toHaveBeenCalled();
  });
});
