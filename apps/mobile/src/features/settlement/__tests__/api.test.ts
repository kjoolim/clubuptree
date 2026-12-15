import {
  listEventItemRsvps,
  listEventItems,
  setMemberItemRsvp,
  upsertEventItem,
} from '../api';

const mockRpc = jest.fn();

jest.mock('../../../lib/supabase/client', () => ({
  getSupabase: () => ({
    rpc: (...args: unknown[]) => mockRpc(...args),
  }),
}));

describe('settlement api', () => {
  beforeEach(() => {
    mockRpc.mockReset();
  });

  it('listEventItems는 zod로 검증한다', async () => {
    mockRpc.mockResolvedValue({
      data: [
        {
          id: 'a1090000-0000-4000-8000-000000000001',
          event_id: 'a1090000-0000-4000-8000-000000000010',
          kind: 'round',
          title: '라운드',
          sort_order: 0,
          attending_count: 2,
          guest_count: 0,
          my_attending: true,
        },
      ],
      error: null,
    });
    const rows = await listEventItems('a1090000-0000-4000-8000-000000000010');
    expect(rows).toHaveLength(1);
    expect(rows[0]?.kind).toBe('round');
    expect(mockRpc).toHaveBeenCalledWith('list_event_items', {
      p_event_id: 'a1090000-0000-4000-8000-000000000010',
    });
  });

  it('upsertEventItem은 uuid를 반환한다', async () => {
    mockRpc.mockResolvedValue({
      data: 'a1090000-0000-4000-8000-000000000002',
      error: null,
    });
    const id = await upsertEventItem({
      event_id: 'a1090000-0000-4000-8000-000000000010',
      kind: 'lunch',
      title: '점심',
    });
    expect(id).toBe('a1090000-0000-4000-8000-000000000002');
  });

  it('listEventItemRsvps는 명부 행을 검증한다', async () => {
    mockRpc.mockResolvedValue({
      data: [
        {
          user_id: 'a1090000-0000-4000-8000-000000000003',
          name: '명부',
          is_placeholder: true,
          attending: true,
          guest_count: 0,
          guest_names: [],
        },
      ],
      error: null,
    });
    const rows = await listEventItemRsvps('a1090000-0000-4000-8000-000000000001');
    expect(rows[0]?.is_placeholder).toBe(true);
    expect(mockRpc).toHaveBeenCalledWith('list_event_item_rsvps', {
      p_item_id: 'a1090000-0000-4000-8000-000000000001',
    });
  });

  it('setMemberItemRsvp는 대리 체크 RPC를 호출한다', async () => {
    mockRpc.mockResolvedValue({ data: { ok: true }, error: null });
    await setMemberItemRsvp(
      'a1090000-0000-4000-8000-000000000001',
      'a1090000-0000-4000-8000-000000000003',
      true,
      0,
    );
    expect(mockRpc).toHaveBeenCalledWith('set_member_item_rsvp', {
      p_item_id: 'a1090000-0000-4000-8000-000000000001',
      p_member_id: 'a1090000-0000-4000-8000-000000000003',
      p_attending: true,
      p_guest_count: 0,
      p_guest_names: [],
    });
  });
});
