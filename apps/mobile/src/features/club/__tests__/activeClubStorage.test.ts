import { keyValueStore } from '../../../lib/platform/keyValueStore';
import {
  clearActiveClubId,
  loadActiveClubId,
  saveActiveClubId,
} from '../activeClubStorage';
import { selectActiveClub } from '../selectActiveClub';
import { useClubStore } from '../clubStore';

const USER = 'u1111111-1111-4111-8111-111111111111';
const CLUB = 'c1111111-1111-4111-8111-111111111111';
const OTHER = 'c2222222-2222-4222-8222-222222222222';

describe('T-015a 활성 클럽 저장', () => {
  beforeEach(async () => {
    await keyValueStore.clear();
    useClubStore.setState({ activeClubId: null, clubs: [], hydrated: true });
  });

  it('저장한 클럽 id를 사용자별로 다시 읽는다', async () => {
    await saveActiveClubId(USER, CLUB);
    await expect(loadActiveClubId(USER)).resolves.toBe(CLUB);
    await expect(loadActiveClubId('u2222222-2222-4222-8222-222222222222')).resolves.toBeNull();
  });

  it('지우면 다시 null이다', async () => {
    await saveActiveClubId(USER, CLUB);
    await clearActiveClubId(USER);
    await expect(loadActiveClubId(USER)).resolves.toBeNull();
  });

  it('깨진 값은 null로 읽는다', async () => {
    await keyValueStore.setItem(`clubuptree:activeClubId:${USER}`, '');
    await expect(loadActiveClubId(USER)).resolves.toBeNull();
  });

  it('selectActiveClub은 스토어와 KeyValueStore를 함께 갱신한다', async () => {
    await selectActiveClub(USER, CLUB);
    expect(useClubStore.getState().activeClubId).toBe(CLUB);
    await expect(loadActiveClubId(USER)).resolves.toBe(CLUB);

    await selectActiveClub(USER, OTHER);
    expect(useClubStore.getState().activeClubId).toBe(OTHER);
    await expect(loadActiveClubId(USER)).resolves.toBe(OTHER);
  });
});
