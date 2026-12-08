import type { KeyValueStore } from "./types";

/**
 * Web KeyValueStore — IndexedDB via a tiny in-memory fallback until idb-keyval (T-009).
 * T-009 will replace the memory map with IndexedDB.
 */
const memory = new Map<string, string>();

export const keyValueStore: KeyValueStore = {
  async getItem(key) {
    return memory.has(key) ? (memory.get(key) ?? null) : null;
  },
  async setItem(key, value) {
    memory.set(key, value);
  },
  async removeItem(key) {
    memory.delete(key);
  },
  async clear() {
    memory.clear();
  },
};
