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
  activeClubId: string | null;
  clubs: ClubSummary[];
  setHydrated: (hydrated: boolean) => void;
  setClubs: (clubs: ClubSummary[]) => void;
  setActiveClubId: (id: string | null) => void;
};

export const useClubStore = create<State>((set) => ({
  hydrated: false,
  activeClubId: null,
  clubs: [],
  setHydrated: (hydrated) => set({ hydrated }),
  setClubs: (clubs) => set({ clubs }),
  setActiveClubId: (activeClubId) => set({ activeClubId }),
}));
