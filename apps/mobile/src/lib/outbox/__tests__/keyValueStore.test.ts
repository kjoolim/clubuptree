import type { KeyValueStore } from "../../platform/types";
import { Outbox } from "../outbox";
import { createKeyValueOutboxStorage } from "../storage";

function createFakeKeyValueStore(): KeyValueStore {
  const map = new Map<string, string>();
  return {
    async getItem(key) {
      return map.has(key) ? (map.get(key) ?? null) : null;
    },
    async setItem(key, value) {
      map.set(key, value);
    },
    async removeItem(key) {
      map.delete(key);
    },
    async clear() {
      map.clear();
    },
  };
}

describe("KeyValueStore 아웃박스 저장소", () => {
  it("가짜 KeyValueStore에 직렬화해 두고 다시 읽는다", async () => {
    const kv = createFakeKeyValueStore();
    const storage = createKeyValueOutboxStorage(kv);
    const outbox = new Outbox(storage, async () => undefined);

    await outbox.enqueue({
      id: "1",
      idempotencyKey: "k1",
      type: "rsvp",
      payload: { ok: true },
      now: 10,
    });

    const raw = await kv.getItem("outbox.v1");
    expect(raw).toContain("k1");

    const again = new Outbox(createKeyValueOutboxStorage(kv), async () => undefined);
    expect(await again.list()).toHaveLength(1);
  });
});
