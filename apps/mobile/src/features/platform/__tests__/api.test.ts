import { isPlatformAdmin } from '../api';

const mockRpc = jest.fn();

jest.mock('../../../lib/supabase/client', () => ({
  getSupabase: () => ({
    rpc: (...args: unknown[]) => mockRpc(...args),
  }),
}));

describe('isPlatformAdmin', () => {
  beforeEach(() => {
    mockRpc.mockReset();
  });

  it('is_platform_admin RPC 결과를 그대로 쓴다', async () => {
    mockRpc.mockResolvedValue({ data: true, error: null });
    await expect(isPlatformAdmin()).resolves.toBe(true);
    expect(mockRpc).toHaveBeenCalledWith('is_platform_admin');
  });

  it('RPC 오류면 던진다', async () => {
    mockRpc.mockResolvedValue({ data: null, error: new Error('nope') });
    await expect(isPlatformAdmin()).rejects.toThrow('nope');
  });
});
