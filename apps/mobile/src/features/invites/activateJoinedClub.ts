import { selectActiveClub } from "../club/selectActiveClub";
import { useClubStore } from "../club/clubStore";
import { listMyClubs } from "../club/membersApi";

/**
 * FLOW-01: 가입 직후 내 클럽 목록·활성 클럽을 맞춘다.
 * CreateClubScreen과 같이 홈에 새 클럽이 바로 보이게 한다 (T-015a).
 */
export async function activateJoinedClub(userId: string, clubId: string): Promise<void> {
  const rows = await listMyClubs();
  useClubStore.getState().setClubs(
    rows.map((r) => ({
      id: r.id,
      name: r.name,
      sport: r.sport,
      role: r.role,
      level: r.level,
    })),
  );
  await selectActiveClub(userId, clubId);
}
