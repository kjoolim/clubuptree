import type { PushRegistrar } from './types';

/** Native push는 T-101. */
export const pushRegistrar: PushRegistrar = {
  async register() {
    return null;
  },
  async current() {
    return null;
  },
  async unregister() {},
};
