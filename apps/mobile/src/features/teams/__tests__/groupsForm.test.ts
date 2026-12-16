import { setLocale, t } from '../../../lib/i18n';
import {
  addableGroupMembers,
  averageSpread,
  buildGroupCardModel,
  buildGroupRows,
  buildGroupsShareText,
  courseLabelsFor,
  fillStarts,
  findMyGroup,
  formatHandicap,
  groupAverages,
  groupsBalanceFailureKey,
  resizeMeta,
  type GroupPlayer,
} from '../groupsForm';

const players: GroupPlayer[] = [
  { user_id: 'a', name: '김운영', handicap: 12 },
  { user_id: 'b', name: '박총무', handicap: 18.4 },
  { user_id: 'c', name: '이성민', handicap: null },
  { user_id: 'd', name: '정태영', handicap: 8 },
  { user_id: 'e', name: '최민지', handicap: 20 },
];
const assignment = { a: 1, b: 1, c: 1, d: 2, e: 2 };
const timeLabel = (hhmm: string) => `T${hhmm}`;
const tr = (key: string, opts?: Record<string, unknown>) => t(key, opts);

describe('골프 조편성 계산 (T-043a, SCR-206)', () => {
  beforeAll(async () => {
    await setLocale('ko');
  });

  it('조별 평균은 확정 핸디만으로 내고, 차이는 소수 첫째 자리', () => {
    const avgs = groupAverages(players, assignment, 3);
    expect(avgs[0]).toBeCloseTo(15.2);
    expect(avgs[1]).toBe(14);
    expect(avgs[2]).toBeNull();
    expect(averageSpread(avgs)).toBe(1.2);
    expect(averageSpread([null, 3])).toBe(0);
  });

  it('핸디 표시는 기록이 없으면 —', () => {
    expect(formatHandicap(null)).toBe('—');
    expect(formatHandicap(18.44)).toBe('18.4');
  });

  it('한 코스 출발은 모두 OUT으로 간격만큼, 자정을 넘기면 티타임을 비운다', () => {
    expect(fillStarts('07:00', 8, 3, 'single', ['OUT', 'IN'])).toEqual([
      { tee: '07:00', course: 'OUT' },
      { tee: '07:08', course: 'OUT' },
      { tee: '07:16', course: 'OUT' },
    ]);
    expect(fillStarts('23:50', 10, 2, 'single', ['OUT', 'IN']).map((m) => m.tee)).toEqual(['23:50', '']);
    expect(fillStarts('', 7, 1, 'single', ['OUT', 'IN'])).toEqual([{ tee: '', course: 'OUT' }]);
  });

  it('채우기 쌍이 코스명+구간이면 그대로 조에 넣는다', () => {
    expect(fillStarts('07:30', 7, 3, 'double', ['레이크 OUT', '밸리 IN'])).toEqual([
      { tee: '07:30', course: '레이크 OUT' },
      { tee: '07:30', course: '밸리 IN' },
      { tee: '07:37', course: '레이크 OUT' },
    ]);
  });

  it('두 코스 출발은 OUT/IN 번갈아 같은 시간대 (1조 OUT 7:00 · 2조 IN 7:00 · 3조 OUT 7:08)', () => {
    expect(fillStarts('07:00', 8, 4, 'double', ['OUT', 'IN'])).toEqual([
      { tee: '07:00', course: 'OUT' },
      { tee: '07:00', course: 'IN' },
      { tee: '07:08', course: 'OUT' },
      { tee: '07:08', course: 'IN' },
    ]);
  });

  it('조 수가 바뀌어도 적어 둔 티타임·코스는 남긴다', () => {
    const meta = resizeMeta([{ tee: '07:00', course: 'OUT' }], 2);
    expect(meta).toEqual([
      { tee: '07:00', course: 'OUT' },
      { tee: '', course: '' },
    ]);
    expect(resizeMeta(meta, 1)).toEqual([{ tee: '07:00', course: 'OUT' }]);
  });

  it('명단은 조장 먼저, 그다음 핸디 낮은 순(기록 없는 회원은 뒤)', () => {
    const rows = buildGroupRows(players, assignment, { 0: 'b' }, [], 2);
    expect(rows[0]!.members.map((m) => m.name)).toEqual(['박총무', '김운영', '이성민']);
    expect(rows[0]!.members[0]!.captain).toBe(true);
    expect(rows[1]!.members.map((m) => m.name)).toEqual(['정태영', '최민지']);
    expect(findMyGroup(rows, 'e')?.no).toBe(2);
    expect(findMyGroup(rows, 'zz')).toBeNull();
    expect(findMyGroup(rows, undefined)).toBeNull();
  });

  it('공유 글에 조별 명단·조장·티타임·코스·핸디 차가 들어간다', () => {
    const rows = buildGroupRows(
      players,
      assignment,
      { 0: 'a' },
      [
        { tee: '07:12', course: 'OUT' },
        { tee: '', course: '' },
      ],
      2,
    );
    const text = buildGroupsShareText(
      { clubName: '굿샷', title: '정기 라운드', dateLabel: '12월 20일 (일)', rows, spread: 1.2, timeLabel },
      tr,
    );
    expect(text).toBe(
      [
        '[굿샷] 정기 라운드 조편성',
        '12월 20일 (일)',
        '',
        '1조 · T07:12 · OUT',
        '김운영(조장) 12, 박총무 18.4, 이성민 —',
        '2조',
        '정태영 8, 최민지 20',
        '',
        '조 평균 핸디 차 1.2',
      ].join('\n'),
    );
  });

  it('회원 보기(핸디 모름) 공유 글은 이름만 쓰고 핸디 차 줄을 뺀다', () => {
    const rows = buildGroupRows(players, assignment, { 1: 'e' }, [], 2);
    const text = buildGroupsShareText(
      { clubName: '굿샷', title: '정기 라운드', dateLabel: 'D', rows, spread: null, timeLabel },
      tr,
    );
    expect(text.split('\n').slice(-1)[0]).toBe('최민지(조장), 정태영');
    expect(text).not.toContain('핸디 차');
  });

  it('이미지 카드 모델은 티타임 미정·핸디 숨김을 반영하고, 보내는 사람을 강조하지 않는다', () => {
    const rows = buildGroupRows(players, assignment, {}, [{ tee: '07:00', course: '' }], 2);
    const model = buildGroupCardModel(
      { clubName: '굿샷', title: '정기 라운드', subtitle: 'S', rows, spread: 1.2, showHandicap: false, timeLabel },
      tr,
    );
    expect(model.title).toBe('정기 라운드 조편성');
    expect(model.groups[0]!.meta).toBe('T07:00');
    expect(model.groups[1]!.meta).toBe('티타임 미정');
    expect(model.groups[1]!.members[0]).toEqual({ name: '정태영', handicap: '', captain: false });
    expect(model.groups.flatMap((g) => g.members).some((m) => 'mine' in m)).toBe(false);
    expect(model.footer).toBe('클럽업트리');
  });

  it('핸디를 보이면 카드에 핸디와 핸디 차가 들어간다', () => {
    const rows = buildGroupRows(players, assignment, {}, [], 2);
    const model = buildGroupCardModel(
      { clubName: '굿샷', title: 'R', subtitle: 'S', rows, spread: 1.2, showHandicap: true, timeLabel },
      tr,
    );
    expect(model.groups[0]!.members.map((m) => m.handicap)).toEqual(['12', '18.4', '—']);
    expect(model.footer).toBe('조 평균 핸디 차 1.2 · 클럽업트리');
  });
});

describe('조편성 후보·실패 원인 (SCR-206 재피드백)', () => {
  it('이미 참석한 회원은 추가 목록에서 빼고, 미참석·명부는 남긴다', () => {
    const roster = [
      { user_id: 'a', name: '김운영' },
      { user_id: 'b', name: '황명부' },
      { user_id: 'c', name: '이성민' },
    ];
    expect(addableGroupMembers(roster, ['a']).map((m) => m.user_id)).toEqual(['b', 'c']);
    expect(addableGroupMembers(roster, [])).toHaveLength(3);
  });

  it('자동 실패를 인원 0·조 인원 불일치·제약 충돌로 나눈다', () => {
    expect(groupsBalanceFailureKey({ playerCount: 0, fits: false, errorName: '' })).toBe(
      'groups.noGoing',
    );
    expect(
      groupsBalanceFailureKey({ playerCount: 6, fits: false, errorName: 'VALIDATION_FAILED' }),
    ).toBe('groups.sizeMismatch');
    expect(
      groupsBalanceFailureKey({ playerCount: 6, fits: true, errorName: 'CONSTRAINT_CONFLICT' }),
    ).toBe('groups.constraintConflict');
    expect(groupsBalanceFailureKey({ playerCount: 6, fits: true, errorName: 'INTERNAL' })).toBe(
      'groups.balanceError',
    );
  });
});

describe('티오프 코스 이름 (FR-B18·B28 ④)', () => {
  it('장소에 코스 이름 2개가 있으면 그것, 없거나 모자라면 클럽 기본값', () => {
    expect(courseLabelsFor(['레이크', '밸리'], ['OUT', 'IN'])).toEqual(['레이크', '밸리']);
    expect(courseLabelsFor(null, ['OUT', 'IN'])).toEqual(['OUT', 'IN']);
    expect(courseLabelsFor(undefined, ['동', '서'])).toEqual(['동', '서']);
    expect(courseLabelsFor(['레이크'], ['OUT', 'IN'])).toEqual(['OUT', 'IN']);
  });
});
