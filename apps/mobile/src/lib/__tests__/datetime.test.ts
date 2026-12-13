import {
  addDays,
  addMinutesSameDay,
  formatDateLabel,
  formatDateTimeLabel,
  formatTimeLabel,
  isDate,
  utcToZoned,
  weekdayOf,
  zonedToUtc,
} from '../datetime';

describe('datetime', () => {
  it('Asia/Seoul 날짜·시각을 UTC로 저장한다', () => {
    expect(zonedToUtc('2026-12-19', '07:00', 'Asia/Seoul')?.toISOString()).toBe(
      '2026-12-18T22:00:00.000Z',
    );
    expect(zonedToUtc('2027-01-01', '00:30', 'Asia/Seoul')?.toISOString()).toBe(
      '2026-12-31T15:30:00.000Z',
    );
  });

  it('UTC를 Asia/Seoul 날짜·시각으로 되돌린다', () => {
    expect(utcToZoned('2026-12-18T22:00:00.000Z', 'Asia/Seoul')).toEqual({
      date: '2026-12-19',
      time: '07:00',
    });
  });

  it('서머타임 지역도 왕복이 맞다', () => {
    const at = zonedToUtc('2026-07-01', '09:15', 'America/New_York');
    expect(at?.toISOString()).toBe('2026-07-01T13:15:00.000Z');
    expect(utcToZoned(at!, 'America/New_York')).toEqual({ date: '2026-07-01', time: '09:15' });
  });

  it('잘못된 값은 null', () => {
    expect(zonedToUtc('2026-02-30', '07:00', 'Asia/Seoul')).toBeNull();
    expect(zonedToUtc('2026-12-19', '24:00', 'Asia/Seoul')).toBeNull();
    expect(zonedToUtc('', '', 'Asia/Seoul')).toBeNull();
    expect(isDate('2026-1-1')).toBe(false);
  });

  it('날짜·시각 계산', () => {
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31');
    expect(addMinutesSameDay('07:00', 180)).toBe('10:00');
    expect(addMinutesSameDay('22:00', 180)).toBeNull();
    expect(weekdayOf('2026-12-19')).toBe(6);
  });

  it('표시: "12월 19일 (토)" · "오전 7:00"', () => {
    expect(formatDateLabel('2026-12-19', 'ko')).toBe('12월 19일 (토)');
    expect(formatTimeLabel('07:00', 'ko')).toBe('오전 7:00');
    expect(formatTimeLabel('18:30', 'ko')).toBe('오후 6:30');
    expect(formatDateLabel('2026-12-19', 'en')).toBe('Sat, Dec 19');
    expect(formatTimeLabel('', 'ko')).toBe('');
  });

  it('날짜+시각: "12월 20일 (일) 오전 7:30" (초 없음)', () => {
    expect(formatDateTimeLabel('2026-12-19T22:30:00.000Z', 'Asia/Seoul', 'ko')).toBe(
      '12월 20일 (일) 오전 7:30',
    );
    expect(formatDateTimeLabel('2026-12-19T22:30:45.123Z', 'Asia/Seoul', 'ko')).toBe(
      '12월 20일 (일) 오전 7:30',
    );
  });
});
