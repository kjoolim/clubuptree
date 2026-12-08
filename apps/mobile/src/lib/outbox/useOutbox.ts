import { useCallback, useEffect, useMemo, useState } from "react";
import { AppState } from "react-native";

import { keyValueStore } from "../platform";
import { Outbox, type EnqueueInput } from "./outbox";
import { createKeyValueOutboxStorage, createMemoryStorage } from "./storage";
import type { OutboxItem, OutboxTransport } from "./types";

export type UseOutboxResult = {
  items: OutboxItem[];
  pendingCount: number;
  failedCount: number;
  enqueue: (input: EnqueueInput) => Promise<OutboxItem>;
  flush: () => Promise<void>;
  outbox: Outbox;
};

let singleton: Outbox | null = null;

export function getOutbox(transport: OutboxTransport, useMemory = false): Outbox {
  if (!singleton) {
    const storage = useMemory
      ? createMemoryStorage()
      : createKeyValueOutboxStorage(keyValueStore);
    singleton = new Outbox(storage, transport);
  }
  return singleton;
}

export function resetOutboxForTests() {
  singleton = null;
}

export function useOutbox(
  transport: OutboxTransport,
  options?: { memory?: boolean },
): UseOutboxResult {
  const outbox = useMemo(
    () => getOutbox(transport, options?.memory ?? false),
    [options?.memory, transport],
  );
  const [items, setItems] = useState<OutboxItem[]>([]);
  const [pendingCount, setPendingCount] = useState(0);
  const [failedCount, setFailedCount] = useState(0);

  const refresh = useCallback(async () => {
    const next = await outbox.list();
    setItems(next);
    setPendingCount(await outbox.pendingCount());
    setFailedCount(await outbox.failedCount());
  }, [outbox]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const enqueue = useCallback(
    async (input: EnqueueInput) => {
      const item = await outbox.enqueue(input);
      await refresh();
      return item;
    },
    [outbox, refresh],
  );

  const flush = useCallback(async () => {
    await outbox.flush();
    await refresh();
  }, [outbox, refresh]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        void flush();
      }
    });
    return () => sub.remove();
  }, [flush]);

  return {
    items,
    pendingCount,
    failedCount,
    enqueue,
    flush,
    outbox,
  };
}
