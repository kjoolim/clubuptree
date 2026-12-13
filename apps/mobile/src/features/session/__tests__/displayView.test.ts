import type { DisplaySnapshot } from '../displayApi';
import { buildDisplayView, formatClock } from '../displayView';

const base: DisplaySnapshot = {
  session_id: 's0000000-0000-4000-8000-000000000001',
  club_name: '위시티 배드민턴',
  event_title: '목요 정기 운동',
  format_label: '25점 1게임',
  checked_in: 22,
  resting: 0,
  kiosk_enabled: false,
  overtime_min: 25,
  check_in_path: '/session/s0000000-0000-4000-8000-000000000001',
  courts: [
    {
      no: 1,
      label: '1번',
      blocked: false,
      game: {
        id: 'g0000000-0000-4000-8000-000000000001',
        status: 'playing',
        team1: ['김도윤', '한지민'],
        team2: ['오성훈', '임채원'],
        team1_ids: [],
        team2_ids: [],
        scores: [{ t1: 18, t2: 15 }],
        called_at: '2026-12-13T11:00:00.000Z',
        started_at: '2026-12-13T11:30:00.000Z',
      },
    },
    {
      no: 3,
      label: '3번',
      blocked: false,
      game: {
        id: 'g0000000-0000-4000-8000-000000000003',
        status: 'called',
        team1: ['강태호', '서하늘'],
        team2: ['신동욱', '문가영'],
        team1_ids: [],
        team2_ids: [],
        scores: [],
        called_at: '2026-12-13T11:40:00.000Z',
        started_at: null,
      },
    },
    {
      no: 4,
      label: '4번',
      blocked: false,
      game: {
        id: 'g0000000-0000-4000-8000-000000000004',
        status: 'playing',
        team1: ['류승민', '배수진'],
        team2: ['권혁', '황보람'],
        team1_ids: [],
        team2_ids: [],
        scores: [{ t1: 25, t2: 23 }],
        called_at: '2026-12-13T11:00:00.000Z',
        started_at: '2026-12-13T11:16:00.000Z',
      },
    },
  ],
  next: [{ rank: 1, game_id: 'g0000000-0000-4000-8000-000000000010', label: 'A vs B' }],
  solo_waiting: 2,
  check_in_list: [],
};

describe('buildDisplayView SCR-613', () => {
  const now = Date.parse('2026-12-13T11:42:00.000Z');

  it('호출 중 코트는 called, 초과는 overtime으로 표시한다', () => {
    const vm = buildDisplayView(base, now);
    expect(vm.title).toBe('위시티 배드민턴 · 목요 정기 운동');
    expect(vm.courts.find((c) => c.no === 3)?.kind).toBe('called');
    expect(vm.courts.find((c) => c.no === 1)?.kind).toBe('playing');
    expect(vm.courts.find((c) => c.no === 4)?.kind).toBe('overtime');
    expect(vm.courts.find((c) => c.no === 4)?.elapsedMin).toBe(26);
    expect(vm.soloWaiting).toBe(2);
  });

  it('시계 문자열을 만든다', () => {
    expect(formatClock(now, 'UTC')).toMatch(/11:42/);
  });
});
