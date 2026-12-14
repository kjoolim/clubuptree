import { Outbox } from "../outbox";
import { createMemoryStorage } from "../storage";
import type { OutboxItem } from "../types";

describe("Outbox", () => {
  it("같은 멱등키는 중복 enqueue를 무시한다", async () => {
    const storage = createMemoryStorage();
    const outbox = new Outbox(storage, async () => undefined);

    const first = await outbox.enqueue({
      id: "1",
      idempotencyKey: "rsvp-1",
      type: "rsvp",
      payload: { status: "going" },
      now: 1000,
    });
    const second = await outbox.enqueue({
      id: "2",
      idempotencyKey: "rsvp-1",
      type: "rsvp",
      payload: { status: "going" },
      now: 2000,
    });

    expect(second.id).toBe(first.id);
    expect(await outbox.list()).toHaveLength(1);
  });

  it("실패 후 flush하면 순서대로 재전송한다", async () => {
    const sent: string[] = [];
    let failOnce = true;
    const storage = createMemoryStorage();
    const outbox = new Outbox(storage, async (item: OutboxItem) => {
      if (failOnce && item.id === "a") {
        failOnce = false;
        throw new Error("network");
      }
      sent.push(item.id);
    });

    await outbox.enqueue({
      id: "a",
      idempotencyKey: "k-a",
      type: "rsvp",
      payload: {},
      now: 1,
    });
    await outbox.enqueue({
      id: "b",
      idempotencyKey: "k-b",
      type: "rsvp",
      payload: {},
      now: 2,
    });

    await outbox.flush();
    expect(await outbox.failedCount()).toBe(1);
    expect(sent).toEqual(["b"]);

    await outbox.flush();
    expect(sent).toEqual(["b", "a"]);
    expect(await outbox.list()).toHaveLength(0);
  });

  it("remove는 해당 항목만 지운다", async () => {
    const outbox = new Outbox(createMemoryStorage(), async () => {
      throw new Error("VALIDATION_FAILED");
    });
    await outbox.enqueue({ id: "a", idempotencyKey: "k-a", type: "t", payload: {}, now: 1 });
    await outbox.enqueue({ id: "b", idempotencyKey: "k-b", type: "t", payload: {}, now: 2 });
    await outbox.flush();
    await outbox.remove("a");
    expect((await outbox.list()).map((item) => item.id)).toEqual(["b"]);
  });

  it("동시에 flush해도 진행 중 작업을 끝까지 기다린다", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let started!: () => void;
    const sawTransport = new Promise<void>((resolve) => {
      started = resolve;
    });
    let transports = 0;
    const outbox = new Outbox(createMemoryStorage(), async () => {
      transports += 1;
      started();
      await gate;
    });
    await outbox.enqueue({ id: "a", idempotencyKey: "k-a", type: "t", payload: {}, now: 1 });

    const first = outbox.flush();
    const second = outbox.flush();
    await sawTransport;
    expect(transports).toBe(1);
    release();
    await Promise.all([first, second]);
    expect(transports).toBe(1);
    expect(await outbox.list()).toHaveLength(0);
  });
});
