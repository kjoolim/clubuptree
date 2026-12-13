import {
  checkInQr,
  confirmAttendance,
  issueAttendanceQr,
  listAttendanceCandidates,
} from '../attendanceApi';

const mockRpc = jest.fn();

jest.mock('../../../lib/supabase/client', () => ({
  getSupabase: () => ({ rpc: (...args: unknown[]) => mockRpc(...args) }),
}));

describe('attendanceApi', () => {
  beforeEach(() => {
    mockRpc.mockReset();
  });

  it('listAttendanceCandidates maps RPC rows', async () => {
    mockRpc.mockResolvedValue({
      data: [
        {
          user_id: 'd4444444-4444-4444-8444-444444444444',
          name: '권명부',
          is_placeholder: true,
          rsvp_going: false,
          already_attended: false,
        },
      ],
      error: null,
    });
    await expect(listAttendanceCandidates('e1111111-1111-4111-8111-111111111111')).resolves.toEqual([
      {
        user_id: 'd4444444-4444-4444-8444-444444444444',
        name: '권명부',
        is_placeholder: true,
        rsvp_going: false,
        already_attended: false,
      },
    ]);
    expect(mockRpc).toHaveBeenCalledWith('list_attendance_candidates', {
      p_event_id: 'e1111111-1111-4111-8111-111111111111',
    });
  });

  it('confirmAttendance maps RPC result', async () => {
    mockRpc.mockResolvedValue({ data: { attended: 2, no_shows: 1 }, error: null });
    await expect(confirmAttendance('e1111111-1111-4111-8111-111111111111', ['u1'])).resolves.toEqual({
      attended: 2,
      no_shows: 1,
    });
  });

  it('issueAttendanceQr maps token', async () => {
    mockRpc.mockResolvedValue({
      data: { token: 'tok', expires_at: '2026-12-09T00:00:30.000Z' },
      error: null,
    });
    await expect(issueAttendanceQr('e1111111-1111-4111-8111-111111111111')).resolves.toMatchObject({
      token: 'tok',
    });
  });

  it('checkInQr returns ok', async () => {
    mockRpc.mockResolvedValue({ data: { ok: true }, error: null });
    await expect(checkInQr('a.b.c')).resolves.toEqual({ ok: true });
  });
});
