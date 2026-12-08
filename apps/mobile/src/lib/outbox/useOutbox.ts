import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';

import { Outbox, type EnqueueInput } from './outbox';
import { createMemoryStorage, createMmkvStorage } from './storage';
import type { OutboxItem, OutboxTransport } from './types';

export type UseOutboxResult = {
  items: OutboxItem[];
  pendingCount: number;
  failedCount: number;
  enqueue: (input: EnqueueInput) => OutboxItem;
  flush: () => Promise<void>;
  outbox: Outbox;
};

let singleton: Outbox | null = null;

export function getOutbox(transport: OutboxTransport, useMemory = false): Outbox {
  if (!singleton) {
    const storage = useMemory ? createMemoryStorage() : createMmkvStorage();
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
  const [items, setItems] = useState<OutboxItem[]>(() => outbox.list());

  const refresh = useCallback(() => {
    setItems(outbox.list());
  }, [outbox]);

  const enqueue = useCallback(
    (input: EnqueueInput) => {
      const item = outbox.enqueue(input);
      refresh();
      return item;
    },
    [outbox, refresh],
  );

  const flush = useCallback(async () => {
    await outbox.flush();
    refresh();
  }, [outbox, refresh]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void flush();
      }
    });
    return () => sub.remove();
  }, [flush]);

  return {
    items,
    pendingCount: outbox.pendingCount(),
    failedCount: outbox.failedCount(),
    enqueue,
    flush,
    outbox,
  };
}
