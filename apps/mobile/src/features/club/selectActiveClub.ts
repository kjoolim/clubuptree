import { saveActiveClubId } from './activeClubStorage';
import { useClubStore } from './clubStore';

/** 활성 클럽을 고르고 KeyValueStore에 기억한다 (T-015a, SCR-406 전환) */
export async function selectActiveClub(userId: string, clubId: string): Promise<void> {
  useClubStore.getState().setActiveClubId(clubId);
  await saveActiveClubId(userId, clubId);
}
