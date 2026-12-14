import type { InstallPrompt } from './types';

/** 네이티브(2차)에는 PWA 설치 안내가 없다 (03 §15.2). */
export const installPrompt: InstallPrompt = {
  async prompt() {
    return 'unavailable';
  },
  isInstallable() {
    return false;
  },
};
