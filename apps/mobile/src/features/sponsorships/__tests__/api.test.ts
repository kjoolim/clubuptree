import { addSponsorship, listClubSponsorships, sponsorshipsToCsv } from '../api';

const mockRpc = jest.fn();

jest.mock('../../../lib/supabase/client', () => ({
  getSupabase: () => ({ rpc: (...args: unknown[]) => mockRpc(...args) }),
}));

describe('sponsorships api', () => {
  beforeEach(() => {
    mockRpc.mockReset();
  });

  it('addSponsorship returns id', async () => {
    mockRpc.mockResolvedValue({ data: 'a1111111-1111-4111-8111-111111111111', error: null });
    await expect(
      addSponsorship({
        club_id: 'b2222222-2222-4222-8222-222222222222',
        sponsor_name: '외부',
        kind: 'cash',
        amount: 50000,
        received_on: '2027-01-01',
      }),
    ).resolves.toBe('a1111111-1111-4111-8111-111111111111');
  });

  it('listClubSponsorships parses rows', async () => {
    mockRpc.mockResolvedValue({
      data: [
        {
          id: 'a1111111-1111-4111-8111-111111111111',
          club_id: 'b2222222-2222-4222-8222-222222222222',
          sponsor_user_id: null,
          sponsor_name: '외부',
          sponsor_label: '외부',
          kind: 'cash',
          amount: 50000,
          currency: 'KRW',
          item: null,
          received_on: '2027-01-01',
          event_id: null,
          award_type_id: null,
          visibility: 'members',
          note: null,
          created_at: '2026-12-09T00:00:00.000Z',
        },
      ],
      error: null,
    });
    await expect(listClubSponsorships('b2222222-2222-4222-8222-222222222222', 2027)).resolves.toHaveLength(1);
  });

  it('sponsorshipsToCsv builds header', () => {
    const csv = sponsorshipsToCsv([]);
    expect(csv.startsWith('received_on,sponsor,kind')).toBe(true);
  });
});
