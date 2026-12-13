import { render, waitFor } from '@testing-library/react-native';
import { Text } from 'react-native';

import { keyValueStore } from '../../../lib/platform/keyValueStore';
import { ActiveClubBootstrap } from '../ActiveClubBootstrap';
import { saveActiveClubId } from '../activeClubStorage';
import { useClubStore } from '../clubStore';

const USER = 'u1111111-1111-4111-8111-111111111111';
const GOLF = 'c1111111-1111-4111-8111-111111111111';
const JOKGU = 'c2222222-2222-4222-8222-222222222222';

const mockListMyClubs = jest.fn();
let mockReady = true;
let mockUser: { id: string } | null = { id: USER };

jest.mock('../../../lib/auth/AuthContext', () => ({
  useAuth: () => ({ ready: mockReady, user: mockUser }),
}));

jest.mock('../membersApi', () => ({
  listMyClubs: () => mockListMyClubs(),
}));

describe('T-015a ActiveClubBootstrap', () => {
  beforeEach(async () => {
    await keyValueStore.clear();
    mockReady = true;
    mockUser = { id: USER };
    mockListMyClubs.mockReset();
    useClubStore.setState({
      activeClubId: null,
      clubs: [],
      hydrated: false,
      entryChoiceDone: false,
    });
  });

  it('저장한 클럽을 복원하고 hydrated를 true로 만든다', async () => {
    mockListMyClubs.mockResolvedValue([
      { id: GOLF, name: '굿샷', sport: 'golf', role: 'owner', level: 1 },
      { id: JOKGU, name: '족구', sport: 'jokgu', role: 'member', level: 2 },
    ]);
    await saveActiveClubId(USER, JOKGU);

    render(
      <ActiveClubBootstrap>
        <Text>ok</Text>
      </ActiveClubBootstrap>,
    );

    await waitFor(() => expect(useClubStore.getState().hydrated).toBe(true));
    expect(useClubStore.getState().activeClubId).toBe(JOKGU);
    expect(useClubStore.getState().clubs).toHaveLength(2);
  });

  it('클럽이 하나면 저장이 없어도 자동 선택하고 저장한다', async () => {
    mockListMyClubs.mockResolvedValue([
      { id: GOLF, name: '굿샷', sport: 'golf', role: 'owner', level: 1 },
    ]);

    render(
      <ActiveClubBootstrap>
        <Text>ok</Text>
      </ActiveClubBootstrap>,
    );

    await waitFor(() => expect(useClubStore.getState().activeClubId).toBe(GOLF));
    await expect(keyValueStore.getItem(`clubuptree:activeClubId:${USER}`)).resolves.toBe(GOLF);
    expect(useClubStore.getState().entryChoiceDone).toBe(true);
  });

  it('클럽이 2개면 시작 분기에서 고르도록 entryChoiceDone을 켜지 않는다', async () => {
    mockListMyClubs.mockResolvedValue([
      { id: GOLF, name: '굿샷', sport: 'golf', role: 'owner', level: 1 },
      { id: JOKGU, name: '족구', sport: 'jokgu', role: 'member', level: 2 },
    ]);

    render(
      <ActiveClubBootstrap>
        <Text>ok</Text>
      </ActiveClubBootstrap>,
    );

    await waitFor(() => expect(useClubStore.getState().hydrated).toBe(true));
    expect(useClubStore.getState().entryChoiceDone).toBe(false);
  });

  it('로그아웃이면 클럽 상태를 비운다', async () => {
    mockUser = null;
    useClubStore.setState({
      activeClubId: GOLF,
      clubs: [{ id: GOLF, name: '굿샷', sport: 'golf', role: 'owner', level: 1 }],
      hydrated: false,
    });

    render(
      <ActiveClubBootstrap>
        <Text>ok</Text>
      </ActiveClubBootstrap>,
    );

    await waitFor(() => expect(useClubStore.getState().hydrated).toBe(true));
    expect(useClubStore.getState()).toMatchObject({ activeClubId: null, clubs: [] });
  });

  it('ready가 아니면 기다린다', () => {
    mockReady = false;
    mockListMyClubs.mockResolvedValue([]);

    render(
      <ActiveClubBootstrap>
        <Text>ok</Text>
      </ActiveClubBootstrap>,
    );

    expect(mockListMyClubs).not.toHaveBeenCalled();
    expect(useClubStore.getState().hydrated).toBe(false);
  });
});
