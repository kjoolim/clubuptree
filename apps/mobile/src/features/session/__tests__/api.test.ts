import { __setSupabaseForTest } from '../../../lib/supabase/client';
import {
  boardStateFromBroadcast,
  checkOut,
  clearCourt,
  courtFinish,
  enqueue,
  invokeSessionDispatch,
  subscribeBoardChannel,
} from '../api';

const mockInvoke = jest.fn();
const mockRpc = jest.fn();

function setClient(extra?: { channel?: jest.Mock; removeChannel?: jest.Mock }) {
  __setSupabaseForTest({
    functions: { invoke: (...args: unknown[]) => mockInvoke(...args) },
    rpc: (...args: unknown[]) => mockRpc(...args),
    channel: extra?.channel ?? jest.fn(),
    removeChannel: extra?.removeChannel ?? jest.fn(),
  } as never);
}

describe('session api dispatch', () => {
  beforeEach(() => {
    mockInvoke.mockReset();
    mockRpc.mockReset();
    setClient();
  });

  afterEach(() => {
    __setSupabaseForTest(null);
  });

  it('invokeSessionDispatch 실패해도 던지지 않는다', async () => {
    mockInvoke.mockRejectedValue(new Error('5xx'));
    await expect(invokeSessionDispatch('s0000000-0000-4000-8000-000000000001')).resolves.toBeUndefined();
  });

  it('invokeSessionDispatch는 error 객체만 있어도 던지지 않는다', async () => {
    mockInvoke.mockResolvedValue({ data: null, error: { message: 'FunctionsHttpError' } });
    await expect(invokeSessionDispatch('s0000000-0000-4000-8000-000000000001')).resolves.toBeUndefined();
  });

  it('enqueue 성공 후 session-dispatch를 호출한다', async () => {
    mockRpc.mockResolvedValue({ data: 'b0000000-0000-4000-8000-000000000099', error: null });
    mockInvoke.mockResolvedValue({ data: {}, error: null });
    const id = await enqueue({
      sessionId: 's0000000-0000-4000-8000-000000000001',
      mode: 'solo',
      userIds: ['a0000000-0000-4000-8000-000000000001'],
    });
    expect(id).toBe('b0000000-0000-4000-8000-000000000099');
    await Promise.resolve();
    expect(mockInvoke).toHaveBeenCalledWith('session-dispatch', {
      body: { session_id: 's0000000-0000-4000-8000-000000000001' },
    });
  });

  it('checkOut·courtFinish·clearCourt 성공 후 dispatch 실패해도 RPC 성공은 유지', async () => {
    mockRpc.mockResolvedValue({ data: null, error: null });
    mockInvoke.mockRejectedValue(new Error('network'));
    await expect(checkOut('s0000000-0000-4000-8000-000000000001')).resolves.toBeUndefined();
    await expect(
      courtFinish('g0000000-0000-4000-8000-000000000001', 's0000000-0000-4000-8000-000000000001', [
        { t1: 21, t2: 19 },
      ]),
    ).resolves.toBeUndefined();
    await expect(
      clearCourt('g0000000-0000-4000-8000-000000000001', 's0000000-0000-4000-8000-000000000001'),
    ).resolves.toBeUndefined();
    expect(mockInvoke).toHaveBeenCalled();
  });
});

describe('session board Realtime', () => {
  afterEach(() => {
    __setSupabaseForTest(null);
  });

  it('boardStateFromBroadcast는 위조 payload를 항상 버린다', () => {
    expect(boardStateFromBroadcast({ forged: true, games: [{ id: 'x' }], status: 'closed' })).toBeNull();
    expect(boardStateFromBroadcast(undefined)).toBeNull();
    expect(boardStateFromBroadcast(null)).toBeNull();
  });

  it('broadcast saved는 private 채널에서 onChange(재조회)만 하고 payload는 읽지 않는다', () => {
    const listeners: Record<string, (...args: unknown[]) => void> = {};
    type Channel = {
      on: jest.Mock;
      subscribe: jest.Mock;
      send: jest.Mock;
    };
    const channel: Channel = {
      on: jest.fn((type: string, filter: { event?: string }, cb: (...args: unknown[]) => void): Channel => {
        if (type === 'broadcast') listeners[`broadcast:${filter.event}`] = cb;
        else listeners.pg = cb;
        return channel;
      }),
      subscribe: jest.fn((): Channel => channel),
      send: jest.fn(),
    };
    const mockChannel = jest.fn(() => channel);
    const mockRemoveChannel = jest.fn();
    setClient({ channel: mockChannel, removeChannel: mockRemoveChannel });

    const onChange = jest.fn();
    const sub = subscribeBoardChannel('s0000000-0000-4000-8000-000000000001', onChange);

    expect(mockChannel).toHaveBeenCalledWith('session:s0000000-0000-4000-8000-000000000001:board', {
      config: { private: true },
    });
    expect(channel.on).toHaveBeenCalledWith('broadcast', { event: 'saved' }, expect.any(Function));

    // 위조 payload를 넘겨도 핸들러 인자를 무시하고 onChange만
    listeners['broadcast:saved']!({
      payload: { forged: true, status: 'closed', games: [{ winner: 1 }] },
    });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith();
    expect(boardStateFromBroadcast({ forged: true, games: [] })).toBeNull();

    sub.notifyReload();
    expect(channel.send).toHaveBeenCalledWith({ type: 'broadcast', event: 'saved', payload: {} });

    sub.close();
    expect(mockRemoveChannel).toHaveBeenCalledWith(channel);
  });
});
