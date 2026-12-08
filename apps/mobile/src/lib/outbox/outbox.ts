import type { OutboxItem, OutboxStorage, OutboxTransport } from './types';

function sortByCreatedAt(items: OutboxItem[]): OutboxItem[] {
  return [...items].sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
}

export type EnqueueInput = {
  id: string;
  idempotencyKey: string;
  type: string;
  payload: unknown;
  now?: number;
};

export class Outbox {
  private processing = false;

  constructor(
    private readonly storage: OutboxStorage,
    private readonly transport: OutboxTransport,
    private readonly maxAttempts = 5,
  ) {}

  list(): OutboxItem[] {
    return sortByCreatedAt(this.storage.read());
  }

  pendingCount(): number {
    return this.list().filter((item) => item.status === 'pending' || item.status === 'failed').length;
  }

  failedCount(): number {
    return this.list().filter((item) => item.status === 'failed').length;
  }

  /** 같은 멱등키는 무시하고 기존 항목을 반환한다 */
  enqueue(input: EnqueueInput): OutboxItem {
    const items = this.list();
    const existing = items.find((item) => item.idempotencyKey === input.idempotencyKey);
    if (existing) {
      return existing;
    }

    const next: OutboxItem = {
      id: input.id,
      idempotencyKey: input.idempotencyKey,
      type: input.type,
      payload: input.payload,
      status: 'pending',
      attempts: 0,
      createdAt: input.now ?? Date.now(),
    };
    this.storage.write([...items, next]);
    return next;
  }

  /** 생성 시각 순으로 전송. 성공한 항목은 제거하고 실패는 failed로 남긴다 */
  async flush(): Promise<void> {
    if (this.processing) return;
    this.processing = true;
    try {
      let items = this.list();
      for (const item of items) {
        if (item.status !== 'pending' && item.status !== 'failed') continue;
        if (item.attempts >= this.maxAttempts) continue;

        items = this.list().map((row) =>
          row.id === item.id ? { ...row, status: 'sending' as const } : row,
        );
        this.storage.write(items);

        try {
          await this.transport(item);
          items = this.list().filter((row) => row.id !== item.id);
          this.storage.write(items);
        } catch (error) {
          const message = error instanceof Error ? error.message : 'unknown';
          items = this.list().map((row) =>
            row.id === item.id
              ? {
                  ...row,
                  status: 'failed' as const,
                  attempts: row.attempts + 1,
                  lastError: message,
                }
              : row,
          );
          this.storage.write(items);
        }
      }
    } finally {
      this.processing = false;
    }
  }
}
