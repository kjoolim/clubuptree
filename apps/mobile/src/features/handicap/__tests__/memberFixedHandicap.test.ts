import {
  getMemberFixedHandicap,
  parseHandicapInput,
  setMemberFixedHandicap,
} from '../api';

const mockRpc = jest.fn();
const mockFrom = jest.fn();

jest.mock('../../../lib/supabase/client', () => ({
  getSupabase: () => ({
    rpc: (...args: unknown[]) => mockRpc(...args),
    from: (...args: unknown[]) => mockFrom(...args),
  }),
}));

describe('CLU-174 member fixed handicap api', () => {
  beforeEach(() => {
    mockRpc.mockReset();
    mockFrom.mockReset();
  });

  it('parseHandicapInput은 빈칸·범위·소수 1자리를 검사한다', () => {
    expect(parseHandicapInput('')).toEqual({ ok: true, value: null });
    expect(parseHandicapInput('  ')).toEqual({ ok: true, value: null });
    expect(parseHandicapInput('12.5')).toEqual({ ok: true, value: 12.5 });
    expect(parseHandicapInput('0')).toEqual({ ok: true, value: 0 });
    expect(parseHandicapInput('54')).toEqual({ ok: true, value: 54 });
    expect(parseHandicapInput('54.1').ok).toBe(false);
    expect(parseHandicapInput('-1').ok).toBe(false);
    expect(parseHandicapInput('12.34').ok).toBe(false);
    expect(parseHandicapInput('abc').ok).toBe(false);
  });

  it('getMemberFixedHandicap는 행이 없으면 null', async () => {
    const maybeSingle = jest.fn().mockResolvedValue({ data: null, error: null });
    const eqUser = jest.fn(() => ({ maybeSingle }));
    const eqClub = jest.fn(() => ({ eq: eqUser }));
    const select = jest.fn(() => ({ eq: eqClub }));
    mockFrom.mockReturnValue({ select });
    await expect(
      getMemberFixedHandicap(
        'c1111111-1111-4111-8111-111111111111',
        'e5555555-5555-4555-8555-555555555555',
      ),
    ).resolves.toBeNull();
    expect(mockFrom).toHaveBeenCalledWith('member_fixed_handicaps');
  });

  it('setMemberFixedHandicap는 RPC로 값·null을 보낸다', async () => {
    mockRpc.mockResolvedValue({ data: null, error: null });
    await setMemberFixedHandicap(
      'c1111111-1111-4111-8111-111111111111',
      'e5555555-5555-4555-8555-555555555555',
      12.5,
    );
    expect(mockRpc).toHaveBeenCalledWith('set_member_fixed_handicap', {
      p_club_id: 'c1111111-1111-4111-8111-111111111111',
      p_user_id: 'e5555555-5555-4555-8555-555555555555',
      p_value: 12.5,
    });
    await setMemberFixedHandicap(
      'c1111111-1111-4111-8111-111111111111',
      'e5555555-5555-4555-8555-555555555555',
      null,
    );
    expect(mockRpc).toHaveBeenLastCalledWith('set_member_fixed_handicap', {
      p_club_id: 'c1111111-1111-4111-8111-111111111111',
      p_user_id: 'e5555555-5555-4555-8555-555555555555',
      p_value: null,
    });
  });
});
