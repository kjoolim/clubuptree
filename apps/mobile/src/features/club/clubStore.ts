import { create } from 'zustand';

import type { SportCode } from './sport';

type ClubSummary = {
  id: string;
  name: string;
  sport: SportCode;
  role: 'owner' | 'admin' | 'member';
  level: number;
};

type State = {
  /** 세션·저장된 클럽 복원이 끝났는지 (T-015a) */
  hydrated: boolean;
  /**
   * 이 JS 세션에서 시작 분기(SCR-005a)를 이미 처리했는지.
   * 새로 열기·로그인 직후에만 다시 묻고, 탭 이동·같은 세션 재진입에서는 묻지 않는다.
   */
  entryChoiceDone: boolean;
  activeClubId: string | null;
  clubs: ClubSummary[];
  setHydrated: (hydrated: boolean) => void;
  setEntryChoiceDone: (done: boolean) => void;
  setClubs: (clubs: ClubSummary[]) => void;
  setActiveClubId: (id: string | null) => void;
};

export const useClubStore = create<State>((set) => ({
  hydrated: false,
  entryChoiceDone: false,
  activeClubId: null,
  clubs: [],
  setHydrated: (hydrated) => set({ hydrated }),
  setEntryChoiceDone: (entryChoiceDone) => set({ entryChoiceDone }),
  setClubs: (clubs) => set({ clubs }),
  setActiveClubId: (activeClubId) => set({ activeClubId }),
}));
