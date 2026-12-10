import {
  countUnreadNotifications,
  getNotificationPrefs,
  listMyNotifications,
  markNotificationRead,
} from '../api';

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

  it('countUnreadNotifications는 읽지 않은 알림만 센다 (상단 종 아이콘 점)', async () => {
    const row = (id: string, read_at: string | null) => ({
      id,
      club_id: null,
      key: 'notice.created',
      title_key: 't',
      body_key: 'b',
      deeplink: '/notices',
      scheduled_at: '2026-12-10T00:00:00Z',
      read_at,
      created_at: '2026-12-10T00:00:00Z',
    });
    mockRpc.mockResolvedValue({
      data: [
        row('a1111111-1111-4111-8111-111111111111', null),
        row('a2222222-2222-4222-8222-222222222222', '2026-12-10T01:00:00Z'),
        row('a3333333-3333-4333-8333-333333333333', null),
      ],
      error: null,
    });
    await expect(countUnreadNotifications()).resolves.toBe(2);
    expect(mockRpc).toHaveBeenCalledWith('list_my_notifications', { p_limit: 50 });
  });
});
