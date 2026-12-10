import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { useClubStore } from '../../club/clubStore';
import { ThemeProvider } from '../../../ui/theme';
import { EventEditorScreen } from '../screens/EventEditorScreen';

const CLUB = 'c1111111-1111-4111-8111-111111111111';
const EVENT = 'e1111111-1111-4111-8111-111111111111';
const MEMBER = 'b2222222-2222-4222-8222-222222222222';

const mockUpsert = jest.fn();
const mockGetForEdit = jest.fn();
const mockReplace = jest.fn();
let mockParams: { id?: string } = {};

jest.mock('expo-router', () => ({
  useRouter: () => ({ replace: mockReplace, push: jest.fn() }),
  useLocalSearchParams: () => mockParams,
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

jest.mock('../api', () => ({
  upsertEvent: (...args: unknown[]) => mockUpsert(...args),
  getEventForEdit: (...args: unknown[]) => mockGetForEdit(...args),
}));

jest.mock('../../club/membersApi', () => ({
  listClubMembers: () =>
    Promise.resolve([
      { user_id: MEMBER, role: 'member', level: 3, is_facilitator: false, name: '박정훈' },
    ]),
}));

function wrap(ui: React.ReactElement) {
  return (
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <ThemeProvider>{ui}</ThemeProvider>
    </SafeAreaProvider>
  );
}

function setClub(sport: 'golf' | 'jokgu') {
  useClubStore.setState({
    activeClubId: CLUB,
    clubs: [{ id: CLUB, name: '굿샷', sport, role: 'owner', level: 1 }],
  });
}

describe('SCR-403 EventEditorScreen (T-020a)', () => {
  beforeEach(() => {
    mockUpsert.mockReset();
    mockGetForEdit.mockReset();
    mockReplace.mockReset();
    mockParams = {};
  });

  it('월례회를 만들면 조편성 하러 가기를 안내한다', async () => {
    setClub('golf');
    mockUpsert.mockResolvedValue(EVENT);
    const screen = await render(wrap(<EventEditorScreen />));

    await fireEvent.press(screen.getByRole('tab', { name: 'events.kind.tournament' }));
    await fireEvent.changeText(screen.getByLabelText('events.editor.name'), '12월 월례회');
    await fireEvent.changeText(screen.getByLabelText('events.editor.starts'), '2026-12-19T07:00');
    await fireEvent.changeText(screen.getByLabelText('events.editor.deadline'), '2026-12-18T20:00');
    await fireEvent.changeText(screen.getByLabelText('events.editor.placeUrl'), 'https://naver.me/x');
    await fireEvent.press(screen.getByRole('button', { name: 'events.editor.round.field' }));
    await fireEvent.changeText(screen.getByLabelText('events.editor.course'), '자이 CC');
    await fireEvent.changeText(screen.getByLabelText('events.editor.teeTime'), '07:12');
    await waitFor(() => expect(screen.getByRole('button', { name: '박정훈' })).toBeTruthy());
    await fireEvent.press(screen.getByRole('button', { name: '박정훈' }));

    await fireEvent.press(screen.getByRole('button', { name: 'events.editor.save' }));

    expect(mockUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        club_id: CLUB,
        kind: 'tournament',
        title: '12월 월례회',
        round_kind: 'field',
        course_name: '자이 CC',
        place_url: 'https://naver.me/x',
        facilitator_ids: [MEMBER],
      }),
    );
    expect(screen.getByText('events.editor.saved.title')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'events.editor.saved.groups' }));
    expect(mockReplace).toHaveBeenCalledWith(`/event/${EVENT}/groups`);
  }, 15000);

  it('족구 클럽에는 골프 라운드 입력이 없다', async () => {
    setClub('jokgu');
    const screen = await render(wrap(<EventEditorScreen />));
    expect(screen.queryByLabelText('events.editor.course')).toBeNull();
    expect(screen.getByRole('switch', { name: 'events.editor.weekly' })).toBeTruthy();
  });

  it('종료가 시작보다 이르면 저장하지 않고 이유를 보여 준다', async () => {
    setClub('jokgu');
    const screen = await render(wrap(<EventEditorScreen />));
    await fireEvent.changeText(screen.getByLabelText('events.editor.name'), '정모');
    await fireEvent.changeText(screen.getByLabelText('events.editor.starts'), '2026-12-19T10:00');
    await fireEvent.changeText(screen.getByLabelText('events.editor.endsTime'), '09:00');
    await fireEvent.press(screen.getByRole('button', { name: 'events.editor.save' }));
    expect(mockUpsert).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('events.editor.errors.endsTime');
  });

  it('수정 모드는 기존 값을 채우고 저장 후 일정 상세로 간다', async () => {
    setClub('golf');
    mockParams = { id: EVENT };
    mockGetForEdit.mockResolvedValue({
      id: EVENT,
      club_id: CLUB,
      kind: 'tournament',
      title: '기존 월례회',
      starts_at: new Date(2026, 11, 19, 7, 0).toISOString(),
      ends_at: null,
      place_name: null,
      place_url: null,
      capacity: 20,
      rsvp_deadline: null,
      round_kind: 'screen',
      course_name: null,
      tee_time: null,
      facilitator_ids: [MEMBER],
    });
    mockUpsert.mockResolvedValue(EVENT);
    const screen = await render(wrap(<EventEditorScreen />));
    await waitFor(() => expect(screen.getByDisplayValue('기존 월례회')).toBeTruthy());
    expect(screen.getByText('events.editor.editTitle')).toBeTruthy();
    expect(screen.queryByRole('switch', { name: 'events.editor.weekly' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'events.editor.save' }));
    expect(mockUpsert).toHaveBeenCalledWith(
      expect.objectContaining({ id: EVENT, kind: 'tournament', facilitator_ids: [MEMBER] }),
    );
    expect(mockReplace).toHaveBeenCalledWith(`/event/${EVENT}`);
  }, 15000);
});
