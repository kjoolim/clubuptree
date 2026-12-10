import { setLocale, t } from '../../../lib/i18n';
import {
  averageSpread,
  buildGroupCardModel,
  buildGroupRows,
  buildGroupsShareText,
  fillTeeTimes,
  findMyGroup,
  formatHandicap,
  groupAverages,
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

  it('첫 티타임부터 간격만큼 채우고 자정을 넘기면 비운다', () => {
    expect(fillTeeTimes('07:00', 8, 3)).toEqual(['07:00', '07:08', '07:16']);
    expect(fillTeeTimes('23:50', 10, 2)).toEqual(['23:50', '']);
    expect(fillTeeTimes('', 7, 2)).toEqual(['', '']);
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

  it('이미지 카드 모델은 내 자리 표시·티타임 미정·핸디 숨김을 반영한다', () => {
    const rows = buildGroupRows(players, assignment, {}, [{ tee: '07:00', course: '' }], 2);
    const model = buildGroupCardModel(
      {
        clubName: '굿샷',
        title: '정기 라운드',
        subtitle: 'S',
        rows,
        spread: null,
        myUserId: 'd',
        showHandicap: false,
        timeLabel,
      },
      tr,
    );
    expect(model.title).toBe('정기 라운드 조편성');
    expect(model.groups[0]!.meta).toBe('T07:00');
    expect(model.groups[1]!.meta).toBe('티타임 미정');
    expect(model.groups[1]!.members[0]).toMatchObject({ name: '정태영', handicap: '', mine: true });
    expect(model.footer).toBe('클럽업트리');
  });
});
