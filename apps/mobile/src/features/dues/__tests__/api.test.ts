import { listClubDues, sendDuesReminders, setDuesPayment, upsertDuesItem } from '../api';

const mockRpc = jest.fn();

jest.mock('../../../lib/supabase/client', () => ({
  getSupabase: () => ({ rpc: (...args: unknown[]) => mockRpc(...args) }),
}));

describe('dues api', () => {
  beforeEach(() => {
    mockRpc.mockReset();
  });

  it('upsertDuesItem returns id', async () => {
    mockRpc.mockResolvedValue({ data: 'a1111111-1111-4111-8111-111111111111', error: null });
    await expect(
      upsertDuesItem({ club_id: 'b2222222-2222-4222-8222-222222222222', title: '1월', amount: 30000 }),
    ).resolves.toBe('a1111111-1111-4111-8111-111111111111');
  });

  it('listClubDues parses rows', async () => {
    mockRpc.mockResolvedValue({
      data: [
        {
          id: 'a1111111-1111-4111-8111-111111111111',
          club_id: 'b2222222-2222-4222-8222-222222222222',
          title: '1월 회비',
          amount: 30000,
          currency: 'KRW',
          due_on: '2027-01-31',
          created_at: '2026-12-09T00:00:00.000Z',
          paid_by_me: false,
          paid_count: 1,
          member_count: 2,
          payments: [
            {
              user_id: 'c3333333-3333-4333-8333-333333333333',
              name: '회원',
              paid: true,
              paid_at: '2026-12-09T00:00:00.000Z',
              memo: null,
            },
          ],
        },
      ],
      error: null,
    });
    await expect(listClubDues('b2222222-2222-4222-8222-222222222222')).resolves.toHaveLength(1);
  });

  it('setDuesPayment returns paid', async () => {
    mockRpc.mockResolvedValue({ data: { ok: true, paid: true }, error: null });
    await expect(
      setDuesPayment('a1111111-1111-4111-8111-111111111111', 'c3333333-3333-4333-8333-333333333333', true),
    ).resolves.toEqual({ ok: true, paid: true });
  });

  it('sendDuesReminders returns count', async () => {
    mockRpc.mockResolvedValue({ data: 2, error: null });
    await expect(sendDuesReminders('a1111111-1111-4111-8111-111111111111')).resolves.toBe(2);
  });
});
