import { createContext, useContext } from 'react';

/**
 * 루트에서 공통 BottomNav를 그리는 스택 상세면 true.
 * BottomActionBar·ScrollScreen이 안전영역 하단을 중복으로 비우지 않게 한다.
 */
export const StackBottomNavContext = createContext(false);

export function useStackBottomNav(): boolean {
  return useContext(StackBottomNavContext);
}
