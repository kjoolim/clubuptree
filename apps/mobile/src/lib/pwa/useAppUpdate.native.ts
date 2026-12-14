/** Native: 웹앱 업데이트 안내 없음. */
export function useAppUpdate(_options?: { enabled?: boolean }): {
  updateAvailable: boolean;
  applyUpdate: () => void;
} {
  return {
    updateAvailable: false,
    applyUpdate: () => undefined,
  };
}
