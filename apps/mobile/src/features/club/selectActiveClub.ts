import { saveActiveClubId } from './activeClubStorage';
import { useClubStore } from './clubStore';

/** 활성 클럽을 고르고 KeyValueStore에 기억한다 (T-015a, SCR-005a 전환) */
export async function selectActiveClub(userId: string, clubId: string): Promise<void> {
  const store = useClubStore.getState();
  store.setActiveClubId(clubId);
  store.setEntryChoiceDone(true);
  await saveActiveClubId(userId, clubId);
}