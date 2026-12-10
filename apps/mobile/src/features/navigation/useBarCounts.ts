import { usePathname } from "expo-router";
import { useEffect, useState } from "react";
import { create } from "zustand";

import { useAuth } from "../../lib/auth/AuthContext";
import { useClubStore } from "../club/clubStore";
import { countMyPendingConfirmations } from "../matches/api";
import { countUnreadNotifications } from "../notifications/api";

/** 확인·알림 읽음 직후 배지를 다시 세게 한다 */
export const useBarCountsRefresh = create<{ version: number; refresh: () => void }>((set) => ({
  version: 0,
  refresh: () => set((s) => ({ version: s.version + 1 })),
}));

/** 상단 바 새 알림 점과 하단 기록 탭 배지 숫자. 화면을 옮길 때마다 다시 센다 */
export function useBarCounts(): { unread: number; pendingConfirmations: number } {
  const { user } = useAuth();
  const clubId = useClubStore((s) => s.activeClubId);
  const pathname = usePathname();
  const version = useBarCountsRefresh((s) => s.version);
  const [unread, setUnread] = useState(0);
  const [pendingConfirmations, setPending] = useState(0);

  useEffect(() => {
    if (!user?.id) return;
    let alive = true;
    void countUnreadNotifications()
      .then((n) => alive && setUnread(n))
      .catch(() => undefined);
    if (clubId) {
      void countMyPendingConfirmations(clubId, user.id)
        .then((n) => alive && setPending(n))
        .catch(() => undefined);
    } else {
      setPending(0);
    }
    return () => {
      alive = false;
    };
  }, [user?.id, clubId, pathname, version]);

  return { unread, pendingConfirmations };
}
