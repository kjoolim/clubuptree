import { checkInQr, confirmAttendance, issueAttendanceQr } from '../attendanceApi';

const mockRpc = jest.fn();

jest.mock('../../../lib/supabase/client', () => ({
  getSupabase: () => ({ rpc: (...args: unknown[]) => mockRpc(...args) }),
}));

describe('attendanceApi', () => {
  beforeEach(() => {
    mockRpc.mockReset();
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
