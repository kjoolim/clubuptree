import { __setSupabaseForTest } from '../../../lib/supabase/client';
import { canManageAttendance, listEventRsvpRoster, setMemberRsvp } from '../rsvpApi';

const EVENT = 'e1111111-1111-4111-8111-111111111111';
const MEMBER = 'b2222222-2222-4222-8222-222222222222';

describe('setMemberRsvp API (CLU-162)', () => {
  afterEach(() => {
    __setSupabaseForTest(null);
  });

  it('set_member_rsvp RPC를 호출하고 결과를 검증한다', async () => {
    const rpc = jest.fn().mockResolvedValue({
      data: { status: 'waitlist', waitlist_pos: 1, xp_awarded: 0 },
      error: null,
    });
    __setSupabaseForTest({ rpc } as never);
    await expect(setMemberRsvp(EVENT, MEMBER, 'going')).resolves.toEqual({
      status: 'waitlist',
      waitlist_pos: 1,
      xp_awarded: 0,
    });
    expect(rpc).toHaveBeenCalledWith('set_member_rsvp', {
      p_event_id: EVENT,
      p_member_id: MEMBER,
      p_status: 'going',
    });
  });

  it('can_manage_attendance·list_event_rsvp_roster를 호출한다', async () => {
    const rpc = jest
      .fn()
      .mockResolvedValueOnce({ data: true, error: null })
      .mockResolvedValueOnce({
        data: [
          {
            user_id: MEMBER,
            name: '민수',
            is_placeholder: false,
            status: 'going',
            waitlist_pos: null,
            set_by_admin: true,
          },
        ],
        error: null,
      });
    __setSupabaseForTest({ rpc } as never);
    await expect(canManageAttendance(EVENT)).resolves.toBe(true);
    await expect(listEventRsvpRoster(EVENT)).resolves.toEqual([
      {
        user_id: MEMBER,
        name: '민수',
        is_placeholder: false,
        status: 'going',
        waitlist_pos: null,
        set_by_admin: true,
      },
    ]);
    expect(rpc).toHaveBeenNthCalledWith(1, 'can_manage_attendance', { p_event: EVENT });
    expect(rpc).toHaveBeenNthCalledWith(2, 'list_event_rsvp_roster', { p_event_id: EVENT });
  });
});
