import {
  compactGroupMeta,
  courseNamesFor,
  formatCourseNameDisplay,
  formatStartCourse,
  parseStartCourse,
  startCoursePair,
} from '../startCourse';

describe('시작 코스 표기 (T-055x)', () => {
  it('코스명+구간을 20자 안에 넣고, 이름이 없으면 구간만', () => {
    expect(formatStartCourse('레이크', 'OUT')).toBe('레이크 OUT');
    expect(formatStartCourse('밸리', 'IN')).toBe('밸리 IN');
    expect(formatStartCourse('마운틴', 'IN')).toBe('마운틴 IN');
    expect(formatStartCourse('', 'OUT')).toBe('OUT');
    expect(formatStartCourse('OUT', 'IN')).toBe('IN');
    expect(formatStartCourse('가'.repeat(20), 'OUT').length).toBe(20);
    expect(formatStartCourse('가'.repeat(20), 'OUT').endsWith(' OUT')).toBe(true);
  });

  it('등록 코스가 있으면 이름+구간으로 읽고, 없으면 자유 입력', () => {
    expect(parseStartCourse('레이크 OUT', ['레이크', '밸리', '마운틴'])).toEqual({
      kind: 'named',
      name: '레이크',
      half: 'OUT',
    });
    expect(parseStartCourse('마운틴 IN', ['레이크', '밸리', '마운틴'])).toEqual({
      kind: 'named',
      name: '마운틴',
      half: 'IN',
    });
    expect(parseStartCourse('OUT', ['레이크', '밸리'])).toEqual({
      kind: 'named',
      name: '레이크',
      half: 'OUT',
    });
    expect(parseStartCourse('10번 홀', [])).toEqual({ kind: 'free', value: '10번 홀' });
    expect(parseStartCourse('', [])).toEqual({ kind: 'free', value: '' });
  });

  it('코스 목록: 골프장 등록 → 장소 이름 → 클럽 동/서. OUT/IN만 있으면 빈 목록', () => {
    expect(courseNamesFor(['레이크', '밸리', '마운틴'], ['OUT', 'IN'], ['OUT', 'IN'])).toEqual([
      '레이크',
      '밸리',
      '마운틴',
    ]);
    expect(courseNamesFor([], ['레이크', '밸리'], ['OUT', 'IN'])).toEqual(['레이크', '밸리']);
    expect(courseNamesFor([], ['OUT', 'IN'], ['동', '서'])).toEqual(['동', '서']);
    expect(courseNamesFor([], ['OUT', 'IN'], ['OUT', 'IN'])).toEqual([]);
    expect(courseNamesFor(null, null, ['OUT', 'IN'])).toEqual([]);
  });

  it('채우기 쌍은 1번 OUT · 2번 IN (코스 하나면 같은 이름)', () => {
    expect(startCoursePair(['레이크', '밸리', '마운틴'], ['OUT', 'IN'])).toEqual([
      '레이크 OUT',
      '밸리 IN',
    ]);
    expect(startCoursePair(['전체 18홀'], ['OUT', 'IN'])).toEqual(['전체 18홀 OUT', '전체 18홀 IN']);
    expect(startCoursePair([], ['OUT', 'IN'])).toEqual(['OUT', 'IN']);
    expect(startCoursePair([], ['동', '서'])).toEqual(['동 OUT', '서 IN']);
  });

  it('칩은 HH:mm · 코스명 구간', () => {
    expect(compactGroupMeta('07:30', '레이크 OUT')).toBe('07:30 · 레이크 OUT');
    expect(compactGroupMeta('07:30', '')).toBe('07:30');
    expect(compactGroupMeta('', '밸리 IN')).toBe('밸리 IN');
  });

  it('일정 상세 코스 줄도 같은 표기. OUT/IN만 있으면 그대로', () => {
    expect(formatCourseNameDisplay('솔빛레이크CC · 레이크/밸리')).toBe(
      '솔빛레이크CC · 레이크 OUT · 밸리 IN',
    );
    expect(formatCourseNameDisplay('솔빛CC · OUT/IN')).toBe('솔빛CC · OUT/IN');
    expect(formatCourseNameDisplay('위시티CC')).toBe('위시티CC');
  });
});
