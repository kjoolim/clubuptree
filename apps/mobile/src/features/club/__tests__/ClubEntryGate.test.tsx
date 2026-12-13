import { render, waitFor } from '@testing-library/react-native';

import { ClubEntryGate } from '../ClubEntryGate';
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

  it('클럽 2개·미선택이면 홈에서 선택 화면으로 보낸다', async () => {
    render(<ClubEntryGate />);
    await waitFor(() =>
      expect(mockReplace).toHaveBeenCalledWith('/club/switch?from=entry'),
    );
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
