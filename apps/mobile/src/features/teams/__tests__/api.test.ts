import {
  invokeTeamsBalance,
  listGroupHandicaps,
  loadGolfGroupsSheet,
  saveTeamSheet,
} from '../api';
import { __setSupabaseForTest } from '../../../lib/supabase/client';

describe('teams api', () => {
  afterEach(() => {
    __setSupabaseForTest(null);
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
});
