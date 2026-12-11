import { formatPendingRequestedAt } from '../pendingTime';

const t = (key: string, opts?: Record<string, unknown>) => {
  if (key === 'club.manage.requestedMinutes') return `${opts?.count}분 전`;
  if (key === 'club.manage.requestedHours') return `${opts?.count}시간 전`;
  if (key === 'club.manage.requestedYesterday') return '어제';
  if (key === 'club.manage.requestedDays') return `${opts?.count}일 전`;
  return key;
};

describe('T-014a formatPendingRequestedAt', () => {
  const now = Date.parse('2026-06-02T12:00:00.000Z');

  it('1시간 안이면 분으로 말한다', () => {
    expect(formatPendingRequestedAt(now - 5 * 60_000, now, t)).toBe('5분 전');
  });

  it('하루 안이면 시간으로 말한다', () => {
    expect(formatPendingRequestedAt(now - 2 * 3_600_000, now, t)).toBe('2시간 전');
  });

  it('하루 지나면 어제로 말한다', () => {
    expect(formatPendingRequestedAt(now - 25 * 3_600_000, now, t)).toBe('어제');
  });

  it('이틀 이상이면 일수로 말한다', () => {
    expect(formatPendingRequestedAt(now - 3 * 86_400_000, now, t)).toBe('3일 전');
  });
});
