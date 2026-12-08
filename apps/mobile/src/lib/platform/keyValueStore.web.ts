import { createStore, del, clear, get, set } from "idb-keyval";

import type { KeyValueStore } from "./types";

const store = createStore("clubuptree", "kv");

/** Web KeyValueStore — IndexedDB (idb-keyval). */
export const keyValueStore: KeyValueStore = {
  async getItem(key) {
    const value = await get<string>(key, store);
    return value ?? null;
  },
  async setItem(key, value) {
    await set(key, value, store);
  },
  async removeItem(key) {
    await del(key, store);
  },
  async clear() {
    await clear(store);
  },
};
