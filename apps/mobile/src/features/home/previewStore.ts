import { create } from "zustand";

/** SCR-106 미리보기: 운영진 홈이 draft 블록을 잠깐 쓰게 함 (FR-E04) */
type State = {
  previewDraft: boolean;
  setPreviewDraft: (on: boolean) => void;
};

export const useHomePreviewStore = create<State>((set) => ({
  previewDraft: false,
  setPreviewDraft: (previewDraft) => set({ previewDraft }),
}));
