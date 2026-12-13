import { useEffect, type ReactNode } from 'react';

import { useAuth } from '../../lib/auth/AuthContext';
import { loadActiveClubId, saveActiveClubId } from './activeClubStorage';
import { useClubStore } from './clubStore';
import { listMyClubs } from './membersApi';
import { resolveActiveClubId } from './resolveActiveClub';

type ClubRow = Awaited<ReturnType<typeof listMyClubs>>[number];

function toSummary(row: ClubRow) {
  return {
    id: row.id,
    name: row.name,
    sport: row.sport,
    role: row.role,
    level: row.level,
  };
}

/**
 * 로그인 후 내 클럽 목록을 읽고, 마지막 활성 클럽을 복원한다 (T-015a).
 * 클럽이 하나면 자동으로 고른다. 새로고침해도 TopBar·홈이 비지 않게 한다.
 */
export function ActiveClubBootstrap({ children }: { children: ReactNode }) {
  const { ready, user } = useAuth();
  const setClubs = useClubStore((s) => s.setClubs);
  const setActiveClubId = useClubStore((s) => s.setActiveClubId);
  const setHydrated = useClubStore((s) => s.setHydrated);
  const setEntryChoiceDone = useClubStore((s) => s.setEntryChoiceDone);

  useEffect(() => {
    if (!ready) return;

    if (!user) {
      useClubStore.setState({
        activeClubId: null,
        clubs: [],
        hydrated: true,
        entryChoiceDone: false,
      });
      return;
    }

    let cancelled = false;
    setHydrated(false);

    void (async () => {
      try {
        const [rows, saved] = await Promise.all([listMyClubs(), loadActiveClubId(user.id)]);
        if (cancelled) return;
        const clubs = rows.map(toSummary);
        const nextId = resolveActiveClubId(
          clubs.map((c) => c.id),
          saved,
        );
        setClubs(clubs);
        setActiveClubId(nextId);
        // 0·1개면 시작 분기에서 선택 화면을 건너뛰므로 세션 내 재질문을 막는다 (SCR-005a)
        if (clubs.length <= 1) {
          setEntryChoiceDone(true);
        }
        if (nextId && nextId !== saved) {
          await saveActiveClubId(user.id, nextId);
        }
      } catch {
        if (!cancelled) {
          setClubs([]);
          setActiveClubId(null);
        }
      } finally {
        if (!cancelled) setHydrated(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [ready, user, setClubs, setActiveClubId, setHydrated, setEntryChoiceDone]);

  return <>{children}</>;
}
