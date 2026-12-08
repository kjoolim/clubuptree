import { create } from 'zustand';

type ClubSummary = {
  id: string;
  name: string;
  sport: 'golf' | 'jokgu';
  role: 'owner' | 'admin' | 'member';
  level: number;
};

type State = {
  activeClubId: string | null;
  clubs: ClubSummary[];
  setClubs: (clubs: ClubSummary[]) => void;
  setActiveClubId: (id: string | null) => void;
};

export const useClubStore = create<State>((set) => ({
  activeClubId: null,
  clubs: [],
  setClubs: (clubs) => set({ clubs }),
  setActiveClubId: (activeClubId) => set({ activeClubId }),
}));
