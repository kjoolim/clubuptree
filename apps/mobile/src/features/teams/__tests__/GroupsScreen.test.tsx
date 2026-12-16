import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { setLocale } from '../../../lib/i18n';
import { ThemeProvider } from '../../../ui/theme';
import { useClubStore } from '../../club/clubStore';
import { GroupsScreen } from '../screens/GroupsScreen';

const CLUB = 'c1111111-1111-4111-8111-111111111111';
const EVENT = 'e1111111-1111-4111-8111-111111111111';
const SHEET = 'f1111111-1111-4111-8111-111111111111';
const u = (n: number) => `a0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const mockCanMake = jest.fn();
const mockSheet = jest.fn();
const mockBalance = jest.fn();
const mockSave = jest.fn();
const mockFinalize = jest.fn();
const mockShareText = jest.fn();
const mockStartDefaults = jest.fn();
const mockGetEventDetail = jest.fn();
const mockListPlayers = jest.fn();
const mockListRoster = jest.fn();
const mockSetMember = jest.fn();

const mockPush = jest.fn();

jest.mock('expo-router', () => ({
  router: { back: jest.fn(), canGoBack: () => true, replace: jest.fn(), push: (...a: unknown[]) => mockPush(...a) },
  useLocalSearchParams: () => ({ id: 'e1111111-1111-4111-8111-111111111111' }),
}));

jest.mock('../../events/rsvpApi', () => ({
  getEventDetail: (...args: unknown[]) => mockGetEventDetail(...args),
  listEventRsvpRoster: (...args: unknown[]) => mockListRoster(...args),
  setMemberRsvp: (...args: unknown[]) => mockSetMember(...args),
}));

function eventDetail(goingNames: string[]) {
  return {
    event: {
      id: EVENT,
      club_id: CLUB,
      title: '12월 정기 라운드',
      starts_at: '2026-12-19T22:00:00.000Z',
      kind: 'regular',
    },
    my_rsvp: { status: 'going' },
    going: goingNames.map((name, i) => ({
      user_id: `a0000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
      name,
    })),
    going_count: goingNames.length,
    waitlist_count: 0,
  };
}

const mockGolfInfo = jest.fn();
const GOLF_INFO = { tee_time: '2026-12-19T22:12:00.000Z', round_kind: 'field', course_name: '위시티CC' };

jest.mock('../api', () => ({
  canMakeTeams: (...args: unknown[]) => mockCanMake(...args),
  getGolfEventInfo: () => mockGolfInfo(),
  loadGolfGroupsSheet: (...args: unknown[]) => mockSheet(...args),
  listEventPlayers: (...args: unknown[]) => mockListPlayers(...args),
  listGroupHandicaps: () =>
    Promise.resolve(
      [12, 18, null, 8, 20, 15].map((h, i) => ({
        user_id: `a0000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
        handicap: h,
        source: h == null ? null : 'handicap_field',
        provisional: h == null,
        gender: i === 4 ? 'female' : i === 2 ? null : 'male',
      })),
    ),
  listSavedGroupConstraints: () => Promise.resolve([]),
  invokeGroupsBalance: (...args: unknown[]) => mockBalance(...args),
  saveTeamSheet: (...args: unknown[]) => mockSave(...args),
  finalizeTeamSheet: (...args: unknown[]) => mockFinalize(...args),
}));

jest.mock('../../club/api', () => ({
  GOLF_START_DEFAULTS: {
    teeIntervalMin: 7,
    splitMinGroups: 5,
    courseLabels: ['OUT', 'IN'],
    genderMixDefault: 'any',
  },
  getGolfStartDefaults: (...args: unknown[]) => mockStartDefaults(...args),
}));

jest.mock('../../club/settingsApi', () => ({
  getClubSettingsOverview: () =>
    Promise.resolve({
      settings: { group_reveal_default: 'on_finalize', group_makers: [] },
      club: { name: '위시티 굿샷', sport: 'golf', region: '화성시' },
      termName: null,
      titleCount: 0,
    }),
}));

jest.mock('../../../lib/platform/shareImage', () => ({
  canRenderCardImage: false,
  shareCardImage: jest.fn(),
  saveCardImage: jest.fn(),
  shareText: (...args: unknown[]) => mockShareText(...args),
}));

jest.mock('../../../lib/auth/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'a0000000-0000-4000-8000-000000000005' } }),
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
        <GroupsScreen />
      </ThemeProvider>
    </SafeAreaProvider>,
  );
}

async function press(name: string | RegExp) {
  await fireEvent.press(screen.getByRole('button', { name }));
}

const finalSheet = {
  id: SHEET,
  mode: 'auto',
  team_count: 2,
  seed: 7,
  version: 3,
  status: 'final',
  team_slots: [
    { user_id: u(1), team_no: 1, is_captain: true },
    { user_id: u(2), team_no: 1, is_captain: false },
    { user_id: u(3), team_no: 1, is_captain: false },
    { user_id: u(4), team_no: 2, is_captain: false },
    { user_id: u(5), team_no: 2, is_captain: true },
    { user_id: u(6), team_no: 2, is_captain: false },
  ],
  team_sheet_groups: [
    { group_no: 1, tee_time: '2026-12-19T22:12:00+00:00', start_course: 'OUT' },
    { group_no: 2, tee_time: '2026-12-19T22:20:00+00:00', start_course: 'IN' },
  ],
};

describe('SCR-206 GroupsScreen (T-043a)', () => {
  beforeAll(async () => {
    await setLocale('ko');
  });

  beforeEach(() => {
    jest.clearAllMocks();
    useClubStore.setState({
      activeClubId: CLUB,
      clubs: [{ id: CLUB, name: '위시티 자이 굿샷', sport: 'golf', role: 'owner', level: 1 }],
    });
    mockGetEventDetail.mockResolvedValue(
      eventDetail(['김운영', '박총무', '이성민', '정태영', '최민지', '한도윤']),
    );
    mockCanMake.mockResolvedValue(true);
    mockSheet.mockResolvedValue(null);
    mockSave.mockResolvedValue({ sheet_id: SHEET, version: 1 });
    mockFinalize.mockResolvedValue(undefined);
    mockShareText.mockResolvedValue('copied');
    mockStartDefaults.mockResolvedValue({ teeIntervalMin: 7, splitMinGroups: 5, courseLabels: ['OUT', 'IN'], genderMixDefault: 'any' });
    mockGolfInfo.mockReset().mockResolvedValue(GOLF_INFO);
    mockListPlayers.mockImplementation(async () => {
      const detail = await mockGetEventDetail();
      return (detail.going as { user_id: string; name: string }[]).map((g) => ({
        ...g,
        is_placeholder: false,
      }));
    });
    mockListRoster.mockResolvedValue([]);
    mockSetMember.mockResolvedValue({ status: 'going', waitlist_pos: null });
  });

  it('참석 1명이면 기본 1조이고, 조 수는 후보 수와 무관하게 늘릴 수 있다', async () => {
    mockGetEventDetail.mockResolvedValue(eventDetail(['김운영']));
    await renderScreen();
    expect(await screen.findByText(/출석 1명 · 1조/)).toBeTruthy();
    expect(screen.queryByText('조 수와 조 인원으로는 참석자가 다 들어가지 않아요')).toBeNull();
    expect(screen.getByRole('button', { name: '조 하나 늘리기' })).toBeEnabled();
    expect(screen.getByRole('button', { name: '조 하나 줄이기' })).toBeDisabled();
    await press('조 하나 늘리기');
    expect(screen.getByText(/출석 1명 · 2조/)).toBeTruthy();
    expect(screen.getByText('조 수와 조 인원으로는 참석자가 다 들어가지 않아요')).toBeTruthy();
    expect(screen.getByRole('button', { name: '조 하나 늘리기' })).toBeEnabled();
  });

  it('참석 응답이 없으면 오류 대신 안내와 회원 추가를 보여 주고 미배정 0명을 남긴다', async () => {
    mockGetEventDetail.mockResolvedValue(eventDetail([]));
    await renderScreen();
    expect(
      await screen.findAllByRole('text', { name: '아직 참석 응답한 회원이 없어요' }),
    ).not.toHaveLength(0);
    expect(screen.queryByText('자동 조편성을 하지 못했어요. 잠시 뒤 다시 해 주세요')).toBeNull();
    expect(screen.getByRole('button', { name: '회원 추가' })).toBeTruthy();
    expect(screen.getByText('미배정 0명')).toBeTruthy();
    expect(screen.getByRole('button', { name: '조 하나 늘리기' })).toBeEnabled();
    await fireEvent.press(screen.getByRole('tab', { name: '자동' }));
    expect(mockBalance).not.toHaveBeenCalled();
    expect(screen.queryByText('자동 조편성을 하지 못했어요. 잠시 뒤 다시 해 주세요')).toBeNull();
    expect(
      screen.getAllByRole('text', { name: '아직 참석 응답한 회원이 없어요' }),
    ).not.toHaveLength(0);
  });

  it('미참석 활성 회원(명부 포함)을 참석으로 넣으면 미배정 목록에 나온다', async () => {
    mockGetEventDetail.mockResolvedValue(eventDetail([]));
    mockListRoster.mockResolvedValue([
      {
        user_id: u(7),
        name: '오앱가입',
        is_placeholder: false,
        status: null,
        set_by_admin: false,
      },
      {
        user_id: u(8),
        name: '황명부',
        is_placeholder: true,
        status: 'not_going',
        set_by_admin: false,
      },
    ]);
    mockSetMember.mockImplementation(async (_event: string, memberId: string) => {
      mockListPlayers.mockResolvedValue([
        {
          user_id: memberId,
          name: memberId === u(8) ? '황명부' : '오앱가입',
          is_placeholder: memberId === u(8),
        },
      ]);
      return { status: 'going', waitlist_pos: null };
    });
    await renderScreen();
    await screen.findAllByRole('text', { name: '아직 참석 응답한 회원이 없어요' });
    await press('회원 추가');
    await screen.findByRole('header', { name: '참석으로 넣을 회원' });
    expect(screen.getByRole('button', { name: '오앱가입' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '황명부, 앱 미가입' })).toBeTruthy();
    expect(screen.getByRole('text', { name: '앱 미가입' })).toBeTruthy();
    await press('황명부, 앱 미가입');
    await waitFor(() => expect(mockSetMember).toHaveBeenCalledWith(EVENT, u(8), 'going'));
    await screen.findByText('미배정 1명');
    expect(screen.getByRole('button', { name: '황명부, 앱 미가입' })).toBeTruthy();
    expect(screen.queryByRole('text', { name: '아직 참석 응답한 회원이 없어요' })).toBeNull();
  });

  it('자동 조편성은 조 인원 불일치와 제약 충돌을 서로 다른 문구로 알린다', async () => {
    await renderScreen();
    await screen.findByText('미배정 6명');
    await press('조 하나 늘리기');
    await press('조 하나 늘리기');
    await press('조 하나 늘리기');
    await press('조 하나 늘리기');
    await press('조 하나 늘리기');
    expect(screen.getByText(/출석 6명 · 7조/)).toBeTruthy();
    expect(screen.getByText('조 수와 조 인원으로는 참석자가 다 들어가지 않아요')).toBeTruthy();
    await fireEvent.press(screen.getByRole('tab', { name: '자동' }));
    expect(mockBalance).not.toHaveBeenCalled();
    expect(
      screen.getAllByRole('text', { name: '조 수와 조 인원으로는 참석자가 다 들어가지 않아요' }),
    ).not.toHaveLength(0);

    mockBalance.mockRejectedValue(
      Object.assign(new Error('CONSTRAINT_CONFLICT'), { name: 'CONSTRAINT_CONFLICT' }),
    );
    await press('조 하나 줄이기');
    await press('조 하나 줄이기');
    await press('조 하나 줄이기');
    await press('조 하나 줄이기');
    await press('조 하나 줄이기');
    expect(screen.getByText(/출석 6명 · 2조/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('tab', { name: '자동' }));
    await waitFor(() => expect(mockBalance).toHaveBeenCalled());
    expect(
      screen.getAllByRole('text', { name: '조건이 서로 맞지 않거나 한 조에 넣을 수 없어요' }),
    ).not.toHaveLength(0);
    expect(screen.queryByText('자동 조편성을 하지 못했어요. 잠시 뒤 다시 해 주세요')).toBeNull();
  });

  it('실제 핸디로 자동 조편성하고 조 인원·조 수를 보낸다 (고정 24 아님)', async () => {
    mockBalance.mockResolvedValue({
      seed: 42,
      groups: [
        { group_no: 1, player_ids: [u(1), u(4), u(5)], avg_handicap: 13.3, captain_id: null },
        { group_no: 2, player_ids: [u(2), u(3), u(6)], avg_handicap: 16.5, captain_id: null },
      ],
      spread: 3.2,
      repeat_pairs: 0,
      constraint_violations: 0,
    });
    await renderScreen();
    await screen.findByText('미배정 6명');
    expect(screen.getByText(/핸디 기록이 없는 회원은 —로 보이고/)).toBeTruthy();
    // FR-B13·B15: 골프는 자동·수동만 (드래프트 없음). T-055y 성별 구성 세그먼트도 tab
    expect(screen.getAllByRole('tab').map((el) => el.props.accessibilityLabel)).toEqual([
      '자동',
      '수동',
      '무관',
      '동성 우선',
      '혼성 우선',
    ]);
    expect(screen.getByRole('button', { name: '성별 미입력 1명' })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: '성별 미입력 1명' }));
    expect(mockPush).toHaveBeenCalledWith('/club/roster?genderMissing=1');

    await press('한 조 2명');
    expect(screen.getByText('12월 정기 라운드 · 12월 20일 (일) · 출석 6명 · 3조')).toBeTruthy();
    await press('한 조 3명');
    expect(screen.getByText('12월 정기 라운드 · 12월 20일 (일) · 출석 6명 · 2조')).toBeTruthy();
    await fireEvent.press(screen.getByRole('tab', { name: '자동' }));
    await waitFor(() => expect(mockBalance).toHaveBeenCalled());
    expect(mockBalance.mock.calls[0][0]).toMatchObject({
      event_id: EVENT,
      group_count: 2,
      group_size: 3,
      player_ids: [u(1), u(2), u(3), u(4), u(5), u(6)],
    });
    await screen.findByText('미배정 0명');
    expect(screen.getByRole('button', { name: '최민지, 핸디 20' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '이성민, 핸디 기록 없음' })).toBeTruthy();
    // 1조 (12+8+20)/3=13.3, 2조 (18+15)/2=16.5 → 차 3.2
    expect(screen.getByText('평균 핸디 13.3 · 3명')).toBeTruthy();
    expect(screen.getByText('조 평균 핸디 차 3.2 · 조금 기울었어요')).toBeTruthy();
    expect(screen.getByRole('button', { name: '바로 공개' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '조편성 확정' })).toBeTruthy();
  });

  it('티타임을 간격으로 채우고, 확정하면 조별 티타임(UTC)·코스를 저장한 뒤 공유 버튼이 나온다', async () => {
    mockBalance.mockResolvedValue({
      seed: 1,
      groups: [
        { group_no: 1, player_ids: [u(1), u(2), u(3)], avg_handicap: 15, captain_id: u(1) },
        { group_no: 2, player_ids: [u(4), u(5), u(6)], avg_handicap: 14.3, captain_id: null },
      ],
      spread: 0.7,
      repeat_pairs: 0,
      constraint_violations: 0,
    });
    await renderScreen();
    await screen.findByText('미배정 6명');
    await fireEvent.press(screen.getByRole('tab', { name: '자동' }));
    await screen.findByText('미배정 0명');

    await press('10분 간격');
    await press('조별 티타임 채우기');
    expect(screen.getByLabelText('티타임 표')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('2조 시작 코스'), ' 10번 홀 ');
    await press('조편성 확정');

    await waitFor(() =>
      expect(mockFinalize).toHaveBeenCalledWith(SHEET, { mode: 'on_finalize', at: undefined }),
    );
    expect(mockSave.mock.calls[0][0]).toMatchObject({
      event_id: EVENT,
      kind: 'golf_groups',
      mode: 'auto',
      team_count: 2,
      groups: [
        { group_no: 1, tee_time: '2026-12-19T22:12:00.000Z', start_course: 'OUT' },
        { group_no: 2, tee_time: '2026-12-19T22:22:00.000Z', start_course: '10번 홀' },
      ],
    });
    expect(mockSave.mock.calls[0][0].slots).toContainEqual({ user_id: u(1), team_no: 1, is_captain: true });

    await screen.findByText('조편성을 확정했어요');
    await press('글로 공유');
    await waitFor(() => expect(mockShareText).toHaveBeenCalled());
    const text = mockShareText.mock.calls[0][1] as string;
    expect(text).toContain('[위시티 자이 굿샷] 12월 정기 라운드 조편성');
    expect(text).toContain('1조 · 07:12 · OUT');
    expect(text).toContain('김운영(조장) 12');
    expect(text).toContain('2조 · 07:22 · 10번 홀');
    expect(text).toContain('조 평균 핸디 차');
    await screen.findByText('글을 복사했어요. 단톡방에 붙여 넣으세요');

    // 핸디 표시를 끄면 이름만
    await fireEvent.press(screen.getByRole('switch', { name: '공유할 때 핸디 표시' }));
    await press('글로 공유');
    const plain = mockShareText.mock.calls[1][1] as string;
    expect(plain).toContain('김운영(조장), 박총무, 이성민');
    expect(plain).not.toContain('핸디 차');
  });

  it('클럽 기본값(기준 조 수 이상)이면 두 코스로 자동 선택하고, 일정에서 한 코스로 바꿀 수 있다 (FR-B18)', async () => {
    mockStartDefaults.mockResolvedValue({ teeIntervalMin: 8, splitMinGroups: 3, courseLabels: ['동', '서'], genderMixDefault: 'any' });
    await renderScreen();
    await screen.findByText('미배정 6명');
    expect(mockStartDefaults).toHaveBeenCalledWith(CLUB);
    expect(screen.getByText('클럽 설정: 3조 이상이면 두 코스로 출발해요')).toBeTruthy();
    // 2조: 기준 3조 미만 → 한 코스. 클럽 코스명 동/서는 '동 OUT'
    expect(screen.getByRole('button', { name: '한 코스 (전부 동 OUT)', selected: true })).toBeTruthy();

    await press('한 조 2명');
    // 3조: 기준 3조 이상 → 두 코스, 클럽 티 간격 8분
    expect(screen.getByRole('button', { name: '두 코스 (동 OUT/서 IN 번갈아)', selected: true })).toBeTruthy();
    expect(screen.getByRole('button', { name: '8분 간격', selected: true })).toBeTruthy();
    await press('조별 티타임 채우기');
    const courseName = (n: number) =>
      screen.getByLabelText(`${n}조 시작 코스`).props.accessibilityValue?.text as string;
    const halfSelected = (n: number) =>
      screen.getByLabelText(`${n}조 OUT`).props.accessibilityState?.selected ? 'OUT' : 'IN';
    expect([courseName(1), courseName(2), courseName(3)]).toEqual(['동', '서', '동']);
    expect([halfSelected(1), halfSelected(2), halfSelected(3)]).toEqual(['OUT', 'IN', 'OUT']);
    expect(screen.getByText('07:12 · 동 OUT')).toBeTruthy();
    expect(screen.getByText('07:12 · 서 IN')).toBeTruthy();
    expect(screen.getByText('07:20 · 동 OUT')).toBeTruthy();
    // 첫 티타임은 로케일, 표는 HH:mm
    expect(screen.getAllByText('오전 7:12')).toHaveLength(1);
    expect(screen.getAllByText('07:12')).toHaveLength(2);
    expect(screen.getAllByText('07:20')).toHaveLength(1);

    await press('한 코스 (전부 동 OUT)');
    await press('조별 티타임 채우기');
    expect([courseName(1), courseName(2), courseName(3)]).toEqual(['동', '동', '동']);
    expect([halfSelected(1), halfSelected(2), halfSelected(3)]).toEqual(['OUT', 'OUT', 'OUT']);
    expect(screen.getAllByText('07:12')).toHaveLength(1);
    expect(screen.getAllByText('07:20')).toHaveLength(1);
    expect(screen.getAllByText('07:28')).toHaveLength(1);
  });

  it('TC-GV-09 일정 장소에 골프장 코스가 연결돼 있으면 OUT/IN 대신 코스 이름으로 출발한다', async () => {
    mockStartDefaults.mockResolvedValue({ teeIntervalMin: 8, splitMinGroups: 3, courseLabels: ['OUT', 'IN'], genderMixDefault: 'any' });
    mockGolfInfo.mockResolvedValue({ ...GOLF_INFO, place: { course_labels: ['레이크', '밸리'] } });
    await renderScreen();
    await screen.findByText('미배정 6명');
    await press('한 조 2명');
    expect(screen.getByRole('button', { name: '두 코스 (레이크 OUT/밸리 IN 번갈아)', selected: true })).toBeTruthy();
    await press('조별 티타임 채우기');
    const courseName = (n: number) =>
      screen.getByLabelText(`${n}조 시작 코스`).props.accessibilityValue?.text as string;
    const halfSelected = (n: number) =>
      screen.getByLabelText(`${n}조 OUT`).props.accessibilityState?.selected ? 'OUT' : 'IN';
    expect([courseName(1), courseName(2), courseName(3)]).toEqual(['레이크', '밸리', '레이크']);
    expect([halfSelected(1), halfSelected(2), halfSelected(3)]).toEqual(['OUT', 'IN', 'OUT']);
    expect(screen.getByText('07:12 · 레이크 OUT')).toBeTruthy();
    expect(screen.getByText('07:12 · 밸리 IN')).toBeTruthy();
  });

  it('27홀 등록 코스는 이름+OUT/IN을 고르고 칩에 마운틴 IN을 보여준다', async () => {
    mockGolfInfo.mockResolvedValue({
      ...GOLF_INFO,
      courses: ['레이크', '밸리', '마운틴'],
      place: { course_labels: ['레이크', '밸리'] },
    });
    await renderScreen();
    await screen.findByText('미배정 6명');
    await press('한 조 2명');
    await press('조별 티타임 채우기');
    expect(screen.getByText('07:12 · 레이크 OUT')).toBeTruthy();
    await press('3조 시작 코스');
    await press('마운틴');
    await press('3조 IN');
    // 기본 간격 7분·한 코스: 07:12, 07:19, 07:26
    expect(screen.getByText('07:26 · 마운틴 IN')).toBeTruthy();
    const timeBox = screen.getByLabelText('1조 티타임');
    expect(timeBox).toBeTruthy();
    expect(screen.getByLabelText('티타임 표')).toBeTruthy();
  });

  it('등록 코스가 있으면 채운 시작 코스를 코스명 OUT 문자열로 저장한다', async () => {
    mockStartDefaults.mockResolvedValue({
      teeIntervalMin: 7,
      splitMinGroups: 2,
      courseLabels: ['OUT', 'IN'],
      genderMixDefault: 'any',
    });
    mockGolfInfo.mockResolvedValue({
      ...GOLF_INFO,
      courses: ['레이크', '밸리', '마운틴'],
    });
    mockBalance.mockResolvedValue({
      seed: 1,
      groups: [
        { group_no: 1, player_ids: [u(1), u(2), u(3)], avg_handicap: 15, captain_id: u(1) },
        { group_no: 2, player_ids: [u(4), u(5), u(6)], avg_handicap: 14.3, captain_id: null },
      ],
      spread: 0.7,
      repeat_pairs: 0,
      constraint_violations: 0,
    });
    await renderScreen();
    await screen.findByText('미배정 6명');
    await press('한 조 3명');
    await fireEvent.press(screen.getByRole('tab', { name: '자동' }));
    await screen.findByText('미배정 0명');
    await press('조별 티타임 채우기');
    expect(screen.getByText('07:12 · 레이크 OUT')).toBeTruthy();
    expect(screen.getByText('07:12 · 밸리 IN')).toBeTruthy();
    await press('조편성 확정');
    await waitFor(() => expect(mockSave).toHaveBeenCalled());
    expect(mockSave.mock.calls[0][0]).toMatchObject({
      groups: [
        { group_no: 1, tee_time: '2026-12-19T22:12:00.000Z', start_course: '레이크 OUT' },
        { group_no: 2, tee_time: '2026-12-19T22:12:00.000Z', start_course: '밸리 IN' },
      ],
    });
  });

  it('미배정 회원이 있으면 확정할 수 없다', async () => {
    await renderScreen();
    await screen.findByText('미배정 6명');
    expect(screen.getByRole('button', { name: '조편성 확정' })).toBeDisabled();
    expect(screen.getByText('미배정 6명을 조에 넣어 주세요')).toBeTruthy();

    await press('김운영');
    await press('2조로');
    expect(screen.getByText('미배정 5명')).toBeTruthy();
  });

  it('회원은 확정된 조편성에서 내 조를 먼저 본다 (핸디는 보이지 않음)', async () => {
    mockCanMake.mockResolvedValue(false);
    mockSheet.mockResolvedValue(finalSheet);
    await renderScreen();
    await screen.findByRole('header', { name: '내 조' });
    expect(screen.getByLabelText('내 조, 2조')).toBeTruthy();
    expect(screen.getByText('07:20 · IN')).toBeTruthy();
    expect(screen.getByLabelText('최민지, 조장')).toBeTruthy();
    expect(screen.queryByText(/평균 핸디/)).toBeNull();
    expect(screen.queryByRole('button', { name: '조편성 확정' })).toBeNull();

    await press('글로 공유');
    const text = mockShareText.mock.calls[0][1] as string;
    expect(text).toContain('최민지(조장), 정태영, 한도윤');
    expect(text).not.toContain('핸디 차');
  });

  it('회원은 조편성이 확정되기 전이면 기다려 달라는 안내를 본다', async () => {
    mockCanMake.mockResolvedValue(false);
    mockSheet.mockResolvedValue({ ...finalSheet, status: 'editing' });
    await renderScreen();
    await screen.findByText(/아직 조편성이 확정되지 않았어요/);
    expect(screen.queryByRole('button', { name: '글로 공유' })).toBeNull();
  });
});
