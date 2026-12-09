import { getNotificationPrefs, listMyNotifications, markNotificationRead } from '../api';

const mockRpc = jest.fn();

jest.mock('../../../lib/supabase/client', () => ({
  getSupabase: () => ({ rpc: (...args: unknown[]) => mockRpc(...args) }),
}));

describe('notifications api', () => {
  beforeEach(() => {
    mockRpc.mockReset();
  });

  it('listMyNotifications parses rows', async () => {
    mockRpc.mockResolvedValue({
      data: [
        {
          id: 'a1111111-1111-4111-8111-111111111111',
          club_id: null,
          key: 'notice.created',
          title_key: 'push.notice.created.title',
          body_key: 'push.notice.created.body',
          params: { title: '공지' },
          deeplink: '/notice/x',
          scheduled_at: '2026-12-09T00:00:00.000Z',
          sent_at: null,
          read_at: null,
          created_at: '2026-12-09T00:00:00.000Z',
        },
      ],
      error: null,
    });
    await expect(listMyNotifications()).resolves.toHaveLength(1);
  });

  it('getNotificationPrefs parses defaults', async () => {
    mockRpc.mockResolvedValue({
      data: { disabled_keys: [], quiet_start: 22, quiet_end: 8 },
      error: null,
    });
    await expect(getNotificationPrefs()).resolves.toMatchObject({ quiet_start: 22 });
  });

  it('markNotificationRead returns ok', async () => {
    mockRpc.mockResolvedValue({ data: { ok: true }, error: null });
    await expect(markNotificationRead('a1111111-1111-4111-8111-111111111111')).resolves.toEqual({
      ok: true,
    });
  });
});
