import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { useClubStore } from '../../club/clubStore';
import { ThemeProvider } from '../../../ui/theme';
import { EventEditorScreen } from '../screens/EventEditorScreen';

const CLUB = 'c1111111-1111-4111-8111-111111111111';
const EVENT = 'e1111111-1111-4111-8111-111111111111';
const MEMBER = 'b2222222-2222-4222-8222-222222222222';

const mockUpsert = jest.fn();
const mockCreateSeries = jest.fn();
const mockGetForEdit = jest.fn();
const mockUpdateSeries = jest.fn();
const mockListScope = jest.fn();
const mockReplace = jest.fn();
const mockListPlaces = jest.fn();
let mockParams: { id?: string } = {};

jest.mock('expo-router', () => ({
  useRouter: () => ({
    replace: mockReplace,
    push: jest.fn(),
    back: jest.fn(),
    canGoBack: () => true,
  }),
  useLocalSearchParams: () => mockParams,
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'ko' } }),
}));

jest.mock('../api', () => ({
  upsertEvent: (...args: unknown[]) => mockUpsert(...args),
  createSeries: (...args: unknown[]) => mockCreateSeries(...args),
  getEventForEdit: (...args: unknown[]) => mockGetForEdit(...args),
  updateSeries: (...args: unknown[]) => mockUpdateSeries(...args),
  listScopeEvents: (...args: unknown[]) => mockListScope(...args),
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

jest.mock('../../roster/api', () => ({
  listRosterMembers: () => Promise.resolve([]),
  createRosterLink: jest.fn(),
}));

const mockUpsertItem = jest.fn();
jest.mock('../../settlement/api', () => ({
  upsertEventItem: (...args: unknown[]) => mockUpsertItem(...args),
  getClubSettlementSettings: () =>
    Promise.resolve({
      settlement_preset: null,
      settlement_preset_config: {},
      cancel_deadline_days: null,
      late_cancel_policy: null,
      late_cancel_percent: null,
    }),
  applyEventSettlementPreset: jest.fn().mockResolvedValue(undefined),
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
    mockCreateSeries.mockReset();
    mockGetForEdit.mockReset();
    mockUpdateSeries.mockReset();
    mockListScope.mockReset();
    mockReplace.mockReset();
    mockListPlaces.mockReset();
    mockListPlaces.mockResolvedValue([]);
    mockUpsertItem.mockReset();
    mockUpsertItem.mockResolvedValue('a1090000-0000-4000-8000-000000000001');
    mockParams = {};
  });

  it('월례회를 고르면 반복이 매월로 채워진다', async () => {
    setClub('golf');
    const screen = await render(wrap(<EventEditorScreen />));
    await fireEvent.press(screen.getByRole('tab', { name: 'events.kind.tournament' }));
    expect(screen.getByRole('tab', { name: 'events.repeat.freq.monthly' })).toHaveProp(
      'accessibilityState',
      { selected: true },
    );
  });

  it('월례회에서 점심·저녁 칩을 고르면 저장 후 항목을 만든다', async () => {
    setClub('golf');
    mockUpsert.mockResolvedValue(EVENT);
    const screen = await render(wrap(<EventEditorScreen />));
    await fireEvent.press(screen.getByRole('tab', { name: 'events.kind.tournament' }));
    await fireEvent.press(screen.getByRole('tab', { name: 'events.repeat.freq.none' }));
    expect(screen.getByRole('button', { name: 'settlement.editor.addLunch' })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'settlement.editor.addLunch' }));
    await fireEvent.press(screen.getByRole('button', { name: 'settlement.editor.addDinner' }));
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
    await waitFor(() => {
      expect(mockUpsertItem).toHaveBeenCalledWith(
        expect.objectContaining({ event_id: EVENT, kind: 'lunch' }),
      );
      expect(mockUpsertItem).toHaveBeenCalledWith(
        expect.objectContaining({ event_id: EVENT, kind: 'dinner' }),
      );
    });
  }, 15000);

  it('월례회를 만들면 조편성 하러 가기를 안내한다', async () => {
    setClub('golf');
    mockUpsert.mockResolvedValue(EVENT);
    const screen = await render(wrap(<EventEditorScreen />));

    await fireEvent.press(screen.getByRole('tab', { name: 'events.kind.tournament' }));
    // 한 번만 만드는 경우: 기본 매월을 끄고 저장
    await fireEvent.press(screen.getByRole('tab', { name: 'events.repeat.freq.none' }));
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
    expect(screen.getByRole('tab', { name: 'events.repeat.freq.none' })).toHaveProp('accessibilityState', {
      selected: true,
    });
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
      series_id: null,
      overridden: [],
      cancelled_at: null,
      facilitator_ids: [MEMBER],
    });
    mockUpsert.mockResolvedValue(EVENT);
    const screen = await render(wrap(<EventEditorScreen />));
    await waitFor(() => expect(screen.getByDisplayValue('기존 월례회')).toBeTruthy());
    expect(screen.getByText('events.editor.editTitle')).toBeTruthy();
    expect(screen.queryByRole('tab', { name: 'events.repeat.freq.none' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'events.editor.save' }));
    expect(mockUpsert).toHaveBeenCalledWith(
      expect.objectContaining({ id: EVENT, kind: 'tournament', facilitator_ids: [MEMBER] }),
    );
    expect(mockReplace).toHaveBeenCalledWith(`/event/${EVENT}`);
  }, 15000);

  describe('반복 일정 수정 범위 (T-020d, FR-A32, SCR-403a)', () => {
    const SERIES = 'a9999999-9999-4999-8999-999999999999';
    const seriesEvent = {
      id: EVENT,
      club_id: CLUB,
      kind: 'tournament',
      title: '굿샷 월례회',
      starts_at: '2099-02-20T22:30:00.000Z',
      ends_at: null,
      place_id: SOL,
      place_name: '솔빛CC',
      place_url: 'https://map.kakao.com/?q=sol',
      capacity: 24,
      rsvp_deadline: null,
      round_kind: null,
      course_name: null,
      tee_time: null,
      series_id: SERIES,
      overridden: [],
      cancelled_at: null,
      facilitator_ids: [],
    };

    beforeEach(() => {
      setClub('golf');
      mockParams = { id: EVENT };
      mockListPlaces.mockResolvedValue(PLACES);
      mockGetForEdit.mockResolvedValue(seriesEvent);
      mockListScope.mockResolvedValue([
        { id: EVENT, startsAt: seriesEvent.starts_at, seriesIndex: 2, overridden: false, responders: ['u1'] },
        { id: 'e3', startsAt: '2099-03-20T22:30:00.000Z', seriesIndex: 3, overridden: true, responders: ['u2'] },
        { id: 'e4', startsAt: '2099-04-17T22:30:00.000Z', seriesIndex: 4, overridden: false, responders: ['u1', 'u3'] },
      ]);
      mockUpdateSeries.mockResolvedValue({ updated: 2, recreated: 0, cancelled: 0, skipped_with_records: 0 });
    });

    it('장소를 바꾸면 범위를 묻고, 이후 일정으로 저장한다', async () => {
      const screen = await render(wrap(<EventEditorScreen />));
      await waitFor(() => expect(screen.getByDisplayValue('굿샷 월례회')).toBeTruthy());
      expect(mockListScope).toHaveBeenCalledWith(SERIES, expect.any(Date));
      await fireEvent.press(screen.getByRole('button', { name: '하늘숲CC' }));
      await fireEvent.press(screen.getByRole('button', { name: 'events.editor.save' }));

      expect(mockUpsert).not.toHaveBeenCalled();
      expect(screen.getByText('events.scope.editTitle')).toBeTruthy();
      expect(screen.getByText('events.scope.changed')).toBeTruthy();
      expect(screen.getAllByRole('radio')).toHaveLength(3);
      expect(screen.getByText('events.scope.notify')).toBeTruthy();
      await fireEvent.press(screen.getByRole('radio', { name: /^events.scope.option.following, / }));
      expect(screen.getByRole('radio', { name: /^events.scope.option.following, / }).props.accessibilityState).toMatchObject({
        checked: true,
      });
      // 따로 고친 3회차는 그대로 둔다
      expect(screen.getByText('events.scope.followingHint. events.scope.keptHint')).toBeTruthy();
      await fireEvent.press(screen.getByRole('button', { name: 'events.scope.save' }));
      expect(mockUpdateSeries).toHaveBeenCalledWith(EVENT, 'following', {
        place_id: SKY,
        place_name: '하늘숲CC',
        place_url: null,
      });
      expect(mockReplace).toHaveBeenCalledWith(`/event/${EVENT}`);
    }, 15000);

    it('날짜를 옮기면 이 일정만 고를 수 있다', async () => {
      const screen = await render(wrap(<EventEditorScreen />));
      await waitFor(() => expect(screen.getByDisplayValue('굿샷 월례회')).toBeTruthy());
      await fireEvent.changeText(screen.getByLabelText('events.editor.startDate'), '2099-02-28');
      await fireEvent.press(screen.getByRole('button', { name: 'events.editor.save' }));
      expect(screen.getAllByRole('radio')).toHaveLength(1);
      await fireEvent.press(screen.getByRole('button', { name: 'events.scope.save' }));
      expect(mockUpdateSeries).toHaveBeenCalledWith(EVENT, 'this', { date: '2099-02-28' });
    }, 15000);

    it('바꾼 게 없으면 묻지 않고 일정 상세로 돌아간다', async () => {
      const screen = await render(wrap(<EventEditorScreen />));
      await waitFor(() => expect(screen.getByDisplayValue('굿샷 월례회')).toBeTruthy());
      await fireEvent.press(screen.getByRole('button', { name: 'events.editor.save' }));
      expect(screen.queryByText('events.scope.editTitle')).toBeNull();
      expect(mockUpdateSeries).not.toHaveBeenCalled();
      expect(mockReplace).toHaveBeenCalledWith(`/event/${EVENT}`);
    }, 15000);

    it('진행자만 바꾸면 범위 시트 없이 upsert로 저장한다 (locked skip 회피)', async () => {
      mockUpsert.mockResolvedValue(EVENT);
      const screen = await render(wrap(<EventEditorScreen />));
      await waitFor(() => expect(screen.getByDisplayValue('굿샷 월례회')).toBeTruthy());
      await fireEvent.press(screen.getByRole('button', { name: '박정훈' }));
      await fireEvent.press(screen.getByRole('button', { name: 'events.editor.save' }));
      expect(screen.queryByText('events.scope.editTitle')).toBeNull();
      expect(mockUpdateSeries).not.toHaveBeenCalled();
      expect(mockUpsert).toHaveBeenCalledWith(
        expect.objectContaining({ id: EVENT, facilitator_ids: [MEMBER] }),
      );
      expect(mockReplace).toHaveBeenCalledWith(`/event/${EVENT}`);
    }, 15000);

    it('이 일정만 저장이 0건이면 upsert로 보강한다', async () => {
      mockUpdateSeries.mockResolvedValue({
        updated: 0,
        recreated: 0,
        cancelled: 0,
        skipped_with_records: 1,
      });
      mockUpsert.mockResolvedValue(EVENT);
      const screen = await render(wrap(<EventEditorScreen />));
      await waitFor(() => expect(screen.getByDisplayValue('굿샷 월례회')).toBeTruthy());
      await fireEvent.press(screen.getByRole('button', { name: '하늘숲CC' }));
      await fireEvent.press(screen.getByRole('button', { name: 'events.editor.save' }));
      expect(screen.getByText('events.scope.editTitle')).toBeTruthy();
      await fireEvent.press(screen.getByRole('radio', { name: /^events.scope.option.this, / }));
      await fireEvent.press(screen.getByRole('button', { name: 'events.scope.save' }));
      expect(mockUpdateSeries).toHaveBeenCalledWith(
        EVENT,
        'this',
        expect.objectContaining({ place_id: SKY }),
      );
      expect(mockUpsert).toHaveBeenCalledWith(
        expect.objectContaining({ id: EVENT, place_id: SKY, place_name: '하늘숲CC' }),
      );
      expect(mockReplace).toHaveBeenCalledWith(`/event/${EVENT}`);
    }, 15000);
  });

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
      series_id: null,
      overridden: [],
      cancelled_at: null,
      facilitator_ids: [],
    });
    const screen = await render(wrap(<EventEditorScreen />));
    await waitFor(() => expect(screen.getByText('✓ 옛 연습장')).toBeTruthy());
    expect(screen.queryByText('✓ 솔빛CC')).toBeNull();
  }, 15000);

  describe('반복 (T-020c, FR-A31 · 목업 EventRepeat)', () => {
    async function fillMonthly() {
      setClub('golf');
      const screen = await render(wrap(<EventEditorScreen />));
      await fireEvent.press(screen.getByRole('tab', { name: 'events.kind.tournament' }));
      await fireEvent.changeText(screen.getByLabelText('events.editor.name'), '굿샷 월례회');
      await fireEvent.changeText(screen.getByLabelText('events.editor.startDate'), '2099-01-18');
      await fireEvent.changeText(screen.getByLabelText('events.editor.startTime'), '07:30');
      await fireEvent.press(screen.getByRole('tab', { name: 'events.repeat.freq.monthly' }));
      return screen;
    }

    it('매월을 고르면 셋째 일요일·1년·미리보기·1년 일정 만들기 버튼이 나온다', async () => {
      const screen = await fillMonthly();
      expect(
        screen.getByRole('button', { name: 'events.repeat.monthly.nthWeekday' }),
      ).toHaveProp('accessibilityState', { selected: true });
      expect(screen.getByRole('button', { name: 'events.repeat.monthly.monthDay' })).toBeTruthy();
      expect(screen.getByRole('button', { name: 'events.repeat.monthly.lastWeekday' })).toBeTruthy();
      expect(screen.getByRole('button', { name: 'events.repeat.end.year' })).toHaveProp(
        'accessibilityState',
        { selected: true },
      );
      expect(screen.getByText('events.repeat.hint.yearGolf')).toBeTruthy();
      expect(screen.getByText('events.repeat.previewTitle')).toBeTruthy();
      // 2099-01-18은 셋째 일요일 → 1/18, 2/15, 3/15
      expect(screen.getByLabelText('events.repeat.dateWithYear 07:30')).toBeTruthy();
      expect(screen.getAllByText('07:30')).toHaveLength(3);
      expect(screen.getByText('events.repeat.previewMore')).toBeTruthy();
      expect(screen.getByText('events.repeat.noteGolf')).toBeTruthy();
      expect(screen.getByRole('button', { name: 'events.repeat.ctaYear' })).toBeTruthy();
    }, 15000);

    it('저장하면 create_series로 보내고 만든 개수를 알려 준다', async () => {
      mockCreateSeries.mockResolvedValue({
        series_id: 'a9999999-9999-4999-8999-999999999999',
        event_ids: Array.from({ length: 12 }, (_, i) => (i === 0 ? EVENT : `${EVENT.slice(0, -2)}${10 + i}`)),
      });
      const screen = await fillMonthly();
      await fireEvent.press(screen.getByRole('button', { name: 'events.repeat.ctaYear' }));
      expect(mockUpsert).not.toHaveBeenCalled();
      expect(mockCreateSeries).toHaveBeenCalledWith(
        expect.objectContaining({
          club_id: CLUB,
          rrule: 'FREQ=MONTHLY;BYDAY=3SU',
          dtstart_local: '2099-01-18T07:30:00',
          until_date: '2099-12-31',
          template: expect.objectContaining({
            title: '굿샷 월례회',
            kind: 'tournament',
            duration_min: 180,
            rsvp_deadline_offset_min: 810,
          }),
        }),
      );
      expect(screen.getByText('events.editor.saved.seriesTitle')).toBeTruthy();
      await fireEvent.press(screen.getByRole('button', { name: 'events.editor.saved.view' }));
      expect(mockReplace).toHaveBeenCalledWith(`/event/${EVENT}`);
    }, 15000);

    it('매주: 요일을 모두 끄면 저장하지 않고 이유를 보여 준다, 계속이면 버튼에 개수가 없다', async () => {
      setClub('jokgu');
      const screen = await render(wrap(<EventEditorScreen />));
      await fireEvent.changeText(screen.getByLabelText('events.editor.name'), '정모');
      await fireEvent.changeText(screen.getByLabelText('events.editor.startDate'), '2099-01-17');
      await fireEvent.press(screen.getByRole('tab', { name: 'events.repeat.freq.weekly' }));
      // 2099-01-17은 토요일
      const sat = screen.getByRole('button', { name: 'events.repeat.wdl6' });
      expect(sat).toHaveProp('accessibilityState', { selected: true });
      await fireEvent.press(screen.getByRole('button', { name: 'events.repeat.end.forever' }));
      expect(screen.getByText('events.repeat.hint.foreverWeekly')).toBeTruthy();
      expect(screen.getByText('events.repeat.previewForever')).toBeTruthy();
      expect(screen.getByText('events.repeat.noteJokgu')).toBeTruthy();
      await fireEvent.press(sat);
      await fireEvent.press(screen.getByRole('button', { name: 'events.repeat.ctaForever' }));
      expect(mockCreateSeries).not.toHaveBeenCalled();
      expect(screen.getByRole('alert')).toHaveTextContent('events.editor.errors.repeatDays');
    }, 15000);

    it('날짜까지: 끝 날짜를 고르면 그 범위로 보낸다', async () => {
      mockCreateSeries.mockResolvedValue({
        series_id: 'a9999999-9999-4999-8999-999999999999',
        event_ids: [EVENT],
      });
      setClub('jokgu');
      const screen = await render(wrap(<EventEditorScreen />));
      await fireEvent.changeText(screen.getByLabelText('events.editor.name'), '격주 정모');
      await fireEvent.changeText(screen.getByLabelText('events.editor.startDate'), '2099-01-17');
      await fireEvent.press(screen.getByRole('tab', { name: 'events.repeat.freq.biweekly' }));
      await fireEvent.press(screen.getByRole('button', { name: 'events.repeat.end.until' }));
      await fireEvent.press(screen.getByRole('button', { name: 'events.repeat.ctaForever' }));
      expect(screen.getByRole('alert')).toHaveTextContent('events.editor.errors.repeatUntil');
      await fireEvent.changeText(screen.getByLabelText('events.repeat.untilDate'), '2099-03-31');
      expect(screen.getByText('events.repeat.hint.until')).toBeTruthy();
      await fireEvent.press(screen.getByRole('button', { name: 'events.repeat.ctaCount' }));
      expect(mockCreateSeries).toHaveBeenCalledWith(
        expect.objectContaining({ rrule: 'FREQ=WEEKLY;INTERVAL=2;BYDAY=SA', until_date: '2099-03-31' }),
      );
    }, 15000);
  });
});

