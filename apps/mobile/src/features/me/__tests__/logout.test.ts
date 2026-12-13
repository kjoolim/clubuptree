import { useClubStore } from '../../club/clubStore';
import { logout } from '../logout';

const calls: string[] = [];
const mockCurrent = jest.fn();
const mockUnregister = jest.fn();
const mockUnregisterToken = jest.fn();

jest.mock('../../../lib/platform/pushRegistrar', () => ({
  pushRegistrar: {
    current: () => mockCurrent(),
    unregister: () => mockUnregister(),
  },
}));

jest.mock('../../notifications/api', () => ({
  unregisterPushToken: (token: string) => mockUnregisterToken(token),
}));

describe('T-010b logout', () => {
  beforeEach(() => {
    calls.length = 0;
    mockCurrent.mockReset().mockResolvedValue({ endpoint: 'https://push.example/abc' });
    mockUnregister.mockReset().mockImplementation(async () => {
      calls.push('browserUnsubscribe');
    });
    mockUnregisterToken.mockReset().mockImplementation(async () => {
      calls.push('serverUnregister');
    });
    useClubStore.setState({
      activeClubId: 'c1',
      clubs: [{ id: 'c1', name: '위시티 족구', sport: 'jokgu', role: 'member', level: 3 }],
    });
  });

  it('푸시 구독을 서버·브라우저 순으로 정리한 다음 signOut 하고 클럽 상태를 비운다', async () => {
    const signOut = jest.fn(async () => {
      calls.push('signOut');
    });
    const queryClient = { clear: jest.fn() };

    await logout({ signOut, queryClient });

    expect(mockUnregisterToken).toHaveBeenCalledWith('https://push.example/abc');
    expect(calls).toEqual(['serverUnregister', 'browserUnsubscribe', 'signOut']);
    expect(queryClient.clear).toHaveBeenCalled();
    expect(useClubStore.getState()).toMatchObject({
      activeClubId: null,
      clubs: [],
      hydrated: true,
      entryChoiceDone: false,
    });
  });

  it('구독이 없으면 서버 호출 없이 signOut 한다', async () => {
    mockCurrent.mockResolvedValue(null);
    const signOut = jest.fn(async () => undefined);

    await logout({ signOut });

    expect(mockUnregisterToken).not.toHaveBeenCalled();
    expect(mockUnregister).not.toHaveBeenCalled();
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it('푸시 정리가 실패해도 로그아웃은 막지 않는다', async () => {
    mockUnregisterToken.mockRejectedValue(new Error('rpc'));
    mockUnregister.mockRejectedValue(new Error('sw'));
    const signOut = jest.fn(async () => undefined);

    await logout({ signOut });

    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it('signOut이 실패하면 오류를 넘기고 클럽 상태를 지우지 않는다', async () => {
    mockCurrent.mockResolvedValue(null);
    const signOut = jest.fn(async () => {
      throw new Error('fail');
    });

    await expect(logout({ signOut })).rejects.toThrow('fail');
    expect(useClubStore.getState().activeClubId).toBe('c1');
  });
});
