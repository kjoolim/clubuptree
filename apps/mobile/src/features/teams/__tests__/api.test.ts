import {
  getGolfEventInfo,
  invokeTeamsBalance,
  listEventPlayers,
  listGroupHandicaps,
  listTeamRatings,
  loadGolfGroupsSheet,
  saveTeamSheet,
  subscribeTeamsChannel,
} from '../api';
import { __setSupabaseForTest } from '../../../lib/supabase/client';

describe('teams api', () => {
  afterEach(() => {
    __setSupabaseForTest(null);
  });

  it('listEventPlayers maps RPC rows', async () => {
    __setSupabaseForTest({
      rpc: async () => ({
        data: [
          {
            user_id: 'd4444444-4444-4444-8444-444444444444',
            name: '권명부',
            is_placeholder: true,
          },
        ],
        error: null,
      }),
    } as never);
    await expect(listEventPlayers('11111111-1111-4111-8111-111111111111')).resolves.toEqual([
      {
        user_id: 'd4444444-4444-4444-8444-444444444444',
        name: '권명부',
        is_placeholder: true,
      },
    ]);
  });

  it('saveTeamSheet CONFLICT_VERSION', async () => {
    __setSupabaseForTest({
      rpc: async () => ({ data: null, error: { message: 'CONFLICT_VERSION' } }),
    } as never);
    await expect(
      saveTeamSheet({
        event_id: '11111111-1111-4111-8111-111111111111',
        mode: 'manual',
        team_count: 2,
        slots: [],
      }),
    ).rejects.toMatchObject({ name: 'CONFLICT_VERSION' });
  });

  it('invokeTeamsBalance parses response', async () => {
    __setSupabaseForTest({
      functions: {
        invoke: async () => ({
          data: {
            seed: 1,
            teams: [
              { team_no: 1, player_ids: ['11111111-1111-4111-8111-111111111111'], avg_rating: 1500 },
              { team_no: 2, player_ids: ['22222222-2222-4222-8222-222222222222'], avg_rating: 1500 },
            ],
            spread: 0,
            repeat_pairs: 0,
            constraint_violations: 0,
          },
          error: null,
        }),
      },
    } as never);
    const r = await invokeTeamsBalance({
      event_id: '11111111-1111-4111-8111-111111111111',
      team_count: 2,
      player_ids: [
        '11111111-1111-4111-8111-111111111111',
        '22222222-2222-4222-8222-222222222222',
      ],
    });
    expect(r.seed).toBe(1);
    expect(r.spread).toBe(0);
  });

  it('saveTeamSheet은 조별 티타임·코스를 groups로 보내고 VALIDATION_FAILED를 알린다', async () => {
    const calls: unknown[] = [];
    __setSupabaseForTest({
      rpc: async (_fn: string, args: unknown) => {
        calls.push(args);
        return { data: null, error: { message: 'VALIDATION_FAILED' } };
      },
    } as never);
    const groups = [{ group_no: 1, tee_time: '2026-12-19T22:12:00.000Z', start_course: 'OUT' }];
    await expect(
      saveTeamSheet({
        event_id: '11111111-1111-4111-8111-111111111111',
        kind: 'golf_groups',
        mode: 'manual',
        team_count: 2,
        slots: [],
        groups,
      }),
    ).rejects.toMatchObject({ name: 'VALIDATION_FAILED' });
    expect(calls[0]).toMatchObject({ p_payload: { groups } });
  });

  it('listGroupHandicaps는 numeric 문자열을 숫자로 읽는다', async () => {
    __setSupabaseForTest({
      rpc: async (fn: string) => {
        expect(fn).toBe('list_group_handicaps');
        return {
          data: [
            { user_id: '11111111-1111-4111-8111-111111111111', handicap: '12.5', source: 'snapshot', provisional: false },
            { user_id: '22222222-2222-4222-8222-222222222222', handicap: null, source: null, provisional: true },
          ],
          error: null,
        };
      },
    } as never);
    const rows = await listGroupHandicaps('33333333-3333-4333-8333-333333333333');
    expect(rows[0]!.handicap).toBe(12.5);
    expect(rows[1]!.handicap).toBeNull();
  });

  it('loadGolfGroupsSheet은 조별 티타임까지 검증해 읽는다', async () => {
    const sheet = {
      id: '44444444-4444-4444-8444-444444444444',
      mode: 'auto',
      team_count: 2,
      seed: 3,
      version: 2,
      status: 'final',
      team_slots: [{ user_id: '11111111-1111-4111-8111-111111111111', team_no: 1, is_captain: true }],
      team_sheet_groups: [{ group_no: 1, tee_time: '2026-12-19T22:12:00+00:00', start_course: null }],
    };
    const chain: Record<string, unknown> = {};
    for (const k of ['select', 'eq', 'order', 'limit']) chain[k] = () => chain;
    chain.maybeSingle = async () => ({ data: sheet, error: null });
    __setSupabaseForTest({ from: () => chain } as never);
    await expect(loadGolfGroupsSheet('33333333-3333-4333-8333-333333333333')).resolves.toEqual(sheet);
    chain.maybeSingle = async () => ({ data: null, error: null });
    await expect(loadGolfGroupsSheet('33333333-3333-4333-8333-333333333333')).resolves.toBeNull();
  });
  it('listTeamRatings는 클럽 족구 실력 점수를 회원별로 읽는다', async () => {
    const calls: unknown[][] = [];
    const chain: Record<string, unknown> = {};
    chain.select = (...a: unknown[]) => (calls.push(['select', ...a]), chain);
    chain.eq = (...a: unknown[]) => {
      calls.push(['eq', ...a]);
      return calls.filter((c) => c[0] === 'eq').length === 2
        ? Promise.resolve({
            data: [{ user_id: '11111111-1111-4111-8111-111111111111', value: '1612.5', provisional: true }],
            error: null,
          })
        : chain;
    };
    __setSupabaseForTest({ from: (t: string) => (calls.push(['from', t]), chain) } as never);
    await expect(listTeamRatings('33333333-3333-4333-8333-333333333333')).resolves.toEqual({
      '11111111-1111-4111-8111-111111111111': { value: 1612.5, provisional: true },
    });
    expect(calls).toEqual([
      ['from', 'player_ratings'],
      ['select', 'user_id, value, provisional'],
      ['eq', 'club_id', '33333333-3333-4333-8333-333333333333'],
      ['eq', 'metric', 'elo'],
    ]);
  });

  it('subscribeTeamsChannel은 private event:{id}:teams에 user_id만 싣고, 나를 뺀 편집자와 저장 알림을 넘긴다', () => {
    const listeners: Record<string, (p?: unknown) => void> = {};
    const channel = {
      on: (type: string, filter: { event: string }, cb: () => void) => {
        listeners[`${type}:${filter.event}`] = cb;
        return channel;
      },
      subscribe: (cb: (status: string) => void) => {
        cb('SUBSCRIBED');
        return channel;
      },
      presenceState: () => ({ me: [{}], other: [{}] }),
      track: jest.fn(async () => 'ok'),
      send: jest.fn(async () => 'ok'),
    };
    const channelFn = jest.fn(() => channel);
    const removeChannel = jest.fn(async () => 'ok');
    __setSupabaseForTest({ channel: channelFn, removeChannel } as never);
    const onViewers = jest.fn();
    const onSaved = jest.fn();
    const sub = subscribeTeamsChannel('e1', 'me', { onViewers, onSaved });
    expect(channelFn).toHaveBeenCalledWith('event:e1:teams', {
      config: { private: true, presence: { key: 'me' } },
    });
    expect(channel.track).toHaveBeenCalledWith({ user_id: 'me' });
    listeners['presence:sync']!();
    expect(onViewers).toHaveBeenCalledWith(['other']);
    listeners['broadcast:saved']!();
    expect(onSaved).toHaveBeenCalled();
    sub.notifySaved();
    expect(channel.send).toHaveBeenCalledWith({ type: 'broadcast', event: 'saved', payload: {} });
    sub.close();
    expect(removeChannel).toHaveBeenCalledWith(channel);
  });

  it('getGolfEventInfo는 골프장 등록 코스 이름을 붙인다', async () => {
    const venueId = '9d000000-0000-4000-8000-000000000001';
    const from = jest.fn((table: string) => {
      if (table === 'events') {
        const chain: Record<string, unknown> = {};
        chain.select = () => chain;
        chain.eq = () => chain;
        chain.single = async () => ({
          data: {
            tee_time: '2026-12-19T22:12:00.000Z',
            round_kind: 'field',
            course_name: '솔빛레이크CC · 레이크/밸리',
            place: { course_labels: ['레이크', '밸리'], golf_venue_id: venueId },
          },
          error: null,
        });
        return chain;
      }
      const chain: Record<string, unknown> = {};
      chain.select = () => chain;
      chain.eq = () => chain;
      chain.order = async () => ({
        data: [{ name: '레이크' }, { name: '밸리' }, { name: '마운틴' }],
        error: null,
      });
      return chain;
    });
    __setSupabaseForTest({ from } as never);
    await expect(getGolfEventInfo('e1111111-1111-4111-8111-111111111111')).resolves.toMatchObject({
      course_name: '솔빛레이크CC · 레이크/밸리',
      courses: ['레이크', '밸리', '마운틴'],
    });
    expect(from).toHaveBeenCalledWith('golf_venue_courses');
  });
});
