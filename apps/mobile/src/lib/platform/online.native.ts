import type { OnlineMonitor } from "./online.types";

/**
 * Native 자리 — M10에서 NetInfo/@react-native-community/netinfo 연결.
 * M0는 온라인으로 가정한다.
 */
export const onlineMonitor: OnlineMonitor = {
  getStatus() {
    return { isOnline: true };
  },
  subscribe(listener) {
    listener({ isOnline: true });
    return () => undefined;
  },
};
