import { render, waitFor } from '@testing-library/react-native';

import { ClubEntryGate, shouldForceClubSwitch } from '../ClubEntryGate';
import { useClubStore } from '../clubStore';

const mockReplace = jest.fn();
let mockPath = '/home';

jest.mock('expo-router', () => ({
  usePathname: () => mockPath,
  useRouter: () => ({ replace: mockReplace }),
}));

describe('ClubEntryGate (SCR-005a)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPath = '/home';
    useClubStore.setState({
      hydrated: true,
      entryChoiceDone: false,
      activeClubId: 'c1111111-1111-4111-8111-111111111111',
      clubs: [
        {
          id: 'c1111111-1111-4111-8111-111111111111',
          name: '굿샷',
          sport: 'golf',
          role: 'owner',
          level: 1,
        },
        {
          id: 'c2222222-2222-4222-8222-222222222222',
          name: '족구',
          sport: 'jokgu',
          role: 'member',
          level: 2,
        },
      ],
    });
  });

  it('홈·탭만 강제 선택 대상이다', () => {
    expect(shouldForceClubSwitch('/home')).toBe(true);
    expect(shouldForceClubSwitch('/club')).toBe(true);
    expect(shouldForceClubSwitch('/club/new')).toBe(false);
    expect(shouldForceClubSwitch('/club/switch')).toBe(false);
    expect(shouldForceClubSwitch('/club/settings')).toBe(false);
  });

  it('클럽 2개·미선택이면 홈에서 선택 화면으로 보낸다', async () => {
    render(<ClubEntryGate />);
    await waitFor(() =>
      expect(mockReplace).toHaveBeenCalledWith('/club/switch?from=entry'),
    );
  });

  it('/club/new 는 가로채지 않는다', async () => {
    mockPath = '/club/new';
    render(<ClubEntryGate />);
    await waitFor(() => expect(useClubStore.getState().hydrated).toBe(true));
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('이미 골랐으면 보내지 않는다', async () => {
    useClubStore.setState({ entryChoiceDone: true });
    render(<ClubEntryGate />);
    await waitFor(() => expect(useClubStore.getState().entryChoiceDone).toBe(true));
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('초대 경로면 선택을 건너뛰고 entryChoiceDone을 켠다', async () => {
    mockPath = '/invite/AB12CD';
    render(<ClubEntryGate />);
    await waitFor(() => expect(useClubStore.getState().entryChoiceDone).toBe(true));
    expect(mockReplace).not.toHaveBeenCalled();
  });
});
