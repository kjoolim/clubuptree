import { listPinnedNotices, markNoticeRead, upsertNotice } from '../api';

const mockRpc = jest.fn();

jest.mock('../../../lib/supabase/client', () => ({
  getSupabase: () => ({ rpc: (...args: unknown[]) => mockRpc(...args) }),
}));

describe('notices api', () => {
  beforeEach(() => {
    mockRpc.mockReset();
  });

  it('upsertNotice returns id', async () => {
    mockRpc.mockResolvedValue({ data: 'a1111111-1111-4111-8111-111111111111', error: null });
    await expect(
      upsertNotice({ club_id: 'c1111111-1111-4111-8111-111111111111', title: '공지', body: '본문', pinned: true }),
    ).resolves.toBe('a1111111-1111-4111-8111-111111111111');
  });

  it('listPinnedNotices parses rows', async () => {
    mockRpc.mockResolvedValue({
      data: [{ id: 'a1111111-1111-4111-8111-111111111111', title: '고정', pinned: true, created_at: '2026-12-09T00:00:00.000Z', read_count: 2 }],
      error: null,
    });
    await expect(listPinnedNotices('c1111111-1111-4111-8111-111111111111')).resolves.toHaveLength(1);
  });

  it('markNoticeRead returns ok', async () => {
    mockRpc.mockResolvedValue({ data: { ok: true }, error: null });
    await expect(markNoticeRead('a1111111-1111-4111-8111-111111111111')).resolves.toEqual({ ok: true });
  });
});
