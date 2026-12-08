import type { OnlineMonitor, OnlineStatus } from "./online.types";

function readStatus(): OnlineStatus {
  if (typeof navigator === "undefined") {
    return { isOnline: true };
  }
  return { isOnline: navigator.onLine };
}

/** Web: navigator.onLine + online/offline 이벤트 */
export const onlineMonitor: OnlineMonitor = {
  getStatus: readStatus,
  subscribe(listener) {
    const emit = () => listener(readStatus());
    if (typeof window === "undefined") {
      return () => undefined;
    }
    window.addEventListener("online", emit);
    window.addEventListener("offline", emit);
    return () => {
      window.removeEventListener("online", emit);
      window.removeEventListener("offline", emit);
    };
  },
};
