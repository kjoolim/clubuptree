import type { KeyValueStore } from "../platform/types";
import type { OutboxItem, OutboxStorage } from "./types";

const KEY = "outbox.v1";

/** 테스트용 가짜 저장소 */
export function createMemoryStorage(seed: OutboxItem[] = []): OutboxStorage {
  let items = [...seed];
  return {
    read: async () => [...items],
    write: async (next) => {
      items = [...next];
    },
  };
}

/** KeyValueStore(웹 IndexedDB / 네이티브 자리) 위에 올리는 아웃박스 저장소 */
export function createKeyValueOutboxStorage(kv: KeyValueStore): OutboxStorage {
  return {
    async read() {
      const raw = await kv.getItem(KEY);
      if (!raw) return [];
      return JSON.parse(raw) as OutboxItem[];
    },
    async write(items) {
      await kv.setItem(KEY, JSON.stringify(items));
    },
  };
}
