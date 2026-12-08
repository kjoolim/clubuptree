import type { OutboxItem, OutboxStorage } from './types';

const KEY = 'outbox.v1';

export function createMemoryStorage(seed: OutboxItem[] = []): OutboxStorage {
  let items = [...seed];
  return {
    read: () => [...items],
    write: (next) => {
      items = [...next];
    },
  };
}

type MmkvModule = {
  MMKV: new (options: { id: string }) => {
    getString: (key: string) => string | undefined;
    set: (key: string, value: string) => void;
  };
};

export function createMmkvStorage(): OutboxStorage {
  // 네이티브 모듈은 런타임에만 로드 (Jest는 memory storage 사용)
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { MMKV } = require('react-native-mmkv') as MmkvModule;
  const mmkv = new MMKV({ id: 'clubuptree-outbox' });
  return {
    read: () => {
      const raw = mmkv.getString(KEY);
      if (!raw) return [];
      return JSON.parse(raw) as OutboxItem[];
    },
    write: (items) => {
      mmkv.set(KEY, JSON.stringify(items));
    },
  };
}
