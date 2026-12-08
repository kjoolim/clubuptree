export type OutboxStatus = "pending" | "sending" | "failed" | "done";

export type OutboxItem = {
  id: string;
  idempotencyKey: string;
  type: string;
  payload: unknown;
  status: OutboxStatus;
  attempts: number;
  createdAt: number;
  lastError?: string;
};

export type OutboxTransport = (item: OutboxItem) => Promise<void>;

export type OutboxStorage = {
  read(): Promise<OutboxItem[]>;
  write(items: OutboxItem[]): Promise<void>;
};
