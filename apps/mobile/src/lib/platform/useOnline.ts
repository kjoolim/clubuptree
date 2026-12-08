import { useEffect, useState } from "react";

import { onlineMonitor } from "./online";

export function useOnline() {
  const [isOnline, setIsOnline] = useState(() => onlineMonitor.getStatus().isOnline);

  useEffect(() => {
    setIsOnline(onlineMonitor.getStatus().isOnline);
    return onlineMonitor.subscribe(({ isOnline: next }) => {
      setIsOnline(next);
    });
  }, []);

  return { isOnline, isOffline: !isOnline };
}
