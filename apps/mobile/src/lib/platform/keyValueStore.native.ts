import type { KeyValueStore } from "./types";

/**
 * Native KeyValueStore placeholder — MMKV는 M10(T-100+)에서 연결.
 * 웹 우선 M0에서는 인메모리만 제공한다.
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
