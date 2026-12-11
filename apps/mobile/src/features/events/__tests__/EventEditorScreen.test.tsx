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
const mockListPlaces = jest.fn();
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

jest.mock('../../../lib/datetime', () => ({
  ...jest.requireActual('../../../lib/datetime'),
  deviceTimeZone: () => 'Asia/Seoul',
}));

// 웹 선택기 대신 값을 직접 넣을 수 있는 입력으로 바꾼다
jest.mock('../../../lib/platform/pickerInput', () => {
  const { TextInput } = jest.requireActual('react-native');
  return {
    PickerInput: ({
      value,
      onChange,
      accessibilityLabel,
    }: {
      value: string;
      onChange: (v: string) => void;
      accessibilityLabel: string;
    }) => <TextInput value={value} onChangeText={onChange} accessibilityLabel={accessibilityLabel} />,
  };
});

jest.mock('../../places/api', () => ({
  listPlaces: (...args: unknown[]) => mockListPlaces(...args),
}));

const SOL = 'f1111111-1111-4111-8111-111111111111';
const SKY = 'f2222222-2222-4222-8222-222222222222';
const OLD = 'f3333333-3333-4333-8333-333333333333';
function place(id: string, name: string, over: Record<string, unknown> = {}) {
  return {
    id,
    club_id: CLUB,
    name,
    map_url: null,
    note: null,
    course_labels: null,
    is_default: false,
    sort: 0,
    archived_at: null,
    ...over,
  };
}
const PLACES = [
  place(SOL, '솔빛CC', { is_default: true, map_url: 'https://map.kakao.com/?q=sol' }),
  place(SKY, '하늘숲CC'),
  place(OLD, '옛 연습장', { archived_at: '2026-01-01T00:00:00Z' }),
];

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
    mockListPlaces.mockReset();
    mockListPlaces.mockResolvedValue([]);
    mockParams = {};
  });

  it('월례회를 만들면 조편성 하러 가기를 안내한다', async () => {
    setClub('golf');
    mockUpsert.mockResolvedValue(EVENT);
    const screen = await render(wrap(<EventEditorScreen />));

    await fireEvent.press(screen.getByRole('tab', { name: 'events.kind.tournament' }));
    await fireEvent.changeText(screen.getByLabelText('events.editor.name'), '12월 월례회');
    await fireEvent.changeText(screen.getByLabelText('events.editor.startDate'), '2099-12-19');
    await fireEvent.changeText(screen.getByLabelText('events.editor.startTime'), '07:00');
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
        starts_at: '2099-12-18T22:00:00.000Z',
        ends_at: '2099-12-19T01:00:00.000Z',
        rsvp_deadline: '2099-12-18T09:00:00.000Z',
        tee_time: '2099-12-18T22:12:00.000Z',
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
    await fireEvent.changeText(screen.getByLabelText('events.editor.startDate'), '2099-12-19');
    await fireEvent.changeText(screen.getByLabelText('events.editor.startTime'), '10:00');
    await fireEvent.changeText(screen.getByLabelText('events.editor.endTime'), '09:00');
    await fireEvent.press(screen.getByRole('button', { name: 'events.editor.save' }));
    expect(mockUpsert).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('events.editor.errors.endTime');
  });

  it('수정 모드는 기존 값을 채우고 저장 후 일정 상세로 간다', async () => {
    setClub('golf');
    mockParams = { id: EVENT };
    mockGetForEdit.mockResolvedValue({
      id: EVENT,
      club_id: CLUB,
      kind: 'tournament',
      title: '기존 월례회',
      starts_at: '2099-12-18T22:00:00.000Z',
      ends_at: null,
      place_id: null,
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

  it('새 일정은 기본 장소가 미리 골라지고, 다른 저장 장소나 직접 입력으로 바꿀 수 있다 (FR-A30)', async () => {
    setClub('golf');
    mockListPlaces.mockResolvedValue(PLACES);
    mockUpsert.mockResolvedValue(EVENT);
    const screen = await render(wrap(<EventEditorScreen />));
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'events.editor.placeChipDefault' }).props.accessibilityState,
      ).toMatchObject({ selected: true }),
    );
    expect(screen.getByText('✓ 솔빛CC')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '옛 연습장' })).toBeNull();
    expect(screen.queryByLabelText('events.editor.placeName')).toBeNull();
    expect(screen.getByText('events.editor.placeHint')).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText('events.editor.name'), '정기 라운드');
    await fireEvent.changeText(screen.getByLabelText('events.editor.startDate'), '2099-12-19');
    await fireEvent.press(screen.getByRole('button', { name: 'events.editor.save' }));
    expect(mockUpsert).toHaveBeenLastCalledWith(
      expect.objectContaining({
        place_id: SOL,
        place_name: '솔빛CC',
        place_url: 'https://map.kakao.com/?q=sol',
      }),
    );
  }, 15000);

  it('다른 장소를 고르면 이름·지도 칸이 나오고 place_id 없이 저장한다', async () => {
    setClub('jokgu');
    mockListPlaces.mockResolvedValue(PLACES);
    mockUpsert.mockResolvedValue(EVENT);
    const screen = await render(wrap(<EventEditorScreen />));
    await waitFor(() => expect(screen.getByText('✓ 솔빛CC')).toBeTruthy());
    await fireEvent.press(screen.getByRole('button', { name: '하늘숲CC' }));
    expect(screen.getByText('✓ 하늘숲CC')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'events.editor.placeOther' }));
    await fireEvent.changeText(screen.getByLabelText('events.editor.placeName'), '동네 공원');
    await fireEvent.changeText(screen.getByLabelText('events.editor.name'), '번개');
    await fireEvent.changeText(screen.getByLabelText('events.editor.startDate'), '2099-12-19');
    await fireEvent.press(screen.getByRole('button', { name: 'events.editor.save' }));
    expect(mockUpsert).toHaveBeenLastCalledWith(
      expect.objectContaining({ place_id: null, place_name: '동네 공원', place_url: null }),
    );
  }, 15000);

  it('저장 장소가 없으면 직접 입력 칸과 장소 관리 안내를 보여 준다', async () => {
    setClub('jokgu');
    const screen = await render(wrap(<EventEditorScreen />));
    await waitFor(() => expect(mockListPlaces).toHaveBeenCalledWith(CLUB));
    expect(screen.getByLabelText('events.editor.placeName')).toBeTruthy();
    expect(screen.getByText('events.editor.placeNoSaved')).toBeTruthy();
  });

  it('수정 모드: 보관한 장소를 쓰던 일정은 그 장소를 고른 채로 보여 준다', async () => {
    setClub('golf');
    mockParams = { id: EVENT };
    mockListPlaces.mockResolvedValue(PLACES);
    mockGetForEdit.mockResolvedValue({
      id: EVENT,
      club_id: CLUB,
      kind: 'regular',
      title: '지난 장소 일정',
      starts_at: '2099-12-18T22:00:00.000Z',
      ends_at: null,
      place_id: OLD,
      place_name: '옛 연습장',
      place_url: null,
      capacity: null,
      rsvp_deadline: null,
      round_kind: null,
      course_name: null,
      tee_time: null,
      facilitator_ids: [],
    });
    const screen = await render(wrap(<EventEditorScreen />));
    await waitFor(() => expect(screen.getByText('✓ 옛 연습장')).toBeTruthy());
    expect(screen.queryByText('✓ 솔빛CC')).toBeNull();
  }, 15000);
});
