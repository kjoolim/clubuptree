import type { OutboxItem, OutboxStorage, OutboxTransport } from "./types";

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
  /** 진행 중인 flush Promise. 동시 호출은 새 작업을 시작하지 않고 이 완료를 기다린다. */
  private processing: Promise<void> | null = null;

  constructor(
    private readonly storage: OutboxStorage,
    private readonly transport: OutboxTransport,
    private readonly maxAttempts = 5,
  ) {}

  async list(): Promise<OutboxItem[]> {
    return sortByCreatedAt(await this.storage.read());
  }

  async pendingCount(): Promise<number> {
    const items = await this.list();
    return items.filter((item) => item.status === "pending" || item.status === "failed").length;
  }

  async failedCount(): Promise<number> {
    const items = await this.list();
    return items.filter((item) => item.status === "failed").length;
  }

  /** 같은 멱등키는 무시하고 기존 항목을 반환한다 */
  async enqueue(input: EnqueueInput): Promise<OutboxItem> {
    const items = await this.list();
    const existing = items.find((item) => item.idempotencyKey === input.idempotencyKey);
    if (existing) {
      return existing;
    }

    const next: OutboxItem = {
      id: input.id,
      idempotencyKey: input.idempotencyKey,
      type: input.type,
      payload: input.payload,
      status: "pending",
      attempts: 0,
      createdAt: input.now ?? Date.now(),
    };
    await this.storage.write([...items, next]);
    return next;
  }

  /** 다시 보내도 소용없는 항목(서버가 거절한 요청)을 지운다 */
  async remove(id: string): Promise<void> {
    const items = await this.list();
    await this.storage.write(items.filter((item) => item.id !== id));
  }

  /** 생성 시각 순으로 전송. 성공한 항목은 제거하고 실패는 failed로 남긴다 */
  async flush(): Promise<void> {
    // 홈·상세·AppState가 동시에 flush해도 전송 전에 load하지 않게 완료를 공유한다 (rsvp-outbox)
    if (this.processing) return this.processing;
    this.processing = this.runFlush().finally(() => {
      this.processing = null;
    });
    return this.processing;
  }

  private async runFlush(): Promise<void> {
    let items = await this.list();
    for (const item of items) {
      if (item.status !== "pending" && item.status !== "failed") continue;
      if (item.attempts >= this.maxAttempts) continue;

      items = (await this.list()).map((row) =>
        row.id === item.id ? { ...row, status: "sending" as const } : row,
      );
      await this.storage.write(items);

      try {
        await this.transport(item);
        items = (await this.list()).filter((row) => row.id !== item.id);
        await this.storage.write(items);
      } catch (error) {
        const message = error instanceof Error ? error.message : "unknown";
        items = (await this.list()).map((row) =>
          row.id === item.id
            ? {
                ...row,
                status: "failed" as const,
                attempts: row.attempts + 1,
                lastError: message,
              }
            : row,
        );
        await this.storage.write(items);
      }
    }
  }
}
