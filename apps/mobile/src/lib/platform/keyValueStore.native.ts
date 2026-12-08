import type { KeyValueStore } from "./types";

/**
 * Native KeyValueStore placeholder — MMKV lands in T-009 / M10.
 * In-memory only so web-first M0 does not pull native native modules yet.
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
