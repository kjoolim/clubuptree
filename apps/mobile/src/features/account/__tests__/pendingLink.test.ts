import { clearPendingLink, loadPendingLink, savePendingLink } from "../pendingLink";

const mockStore = new Map<string, string>();

jest.mock("../../../lib/platform/keyValueStore", () => ({
  keyValueStore: {
    getItem: async (k: string) => mockStore.get(k) ?? null,
    setItem: async (k: string, v: string) => {
      mockStore.set(k, v);
    },
    removeItem: async (k: string) => {
      mockStore.delete(k);
    },
  },
}));

const VALUE = {
  provider: "kakao" as const,
  email: "a@x.com",
  providers: ["email"],
  stage: "link" as const,
};

describe("이미 가입된 이메일 진행 상태 (SCR-012b)", () => {
  beforeEach(() => mockStore.clear());

  it("저장한 값을 30분 안에는 다시 읽는다", async () => {
    await savePendingLink(VALUE, 1_000);
    expect(await loadPendingLink(1_000 + 29 * 60 * 1000)).toEqual({ ...VALUE, createdAt: 1_000 });
  });

  it("30분이 지나면 버린다", async () => {
    await savePendingLink(VALUE, 1_000);
    expect(await loadPendingLink(1_000 + 31 * 60 * 1000)).toBeNull();
    expect(mockStore.size).toBe(0);
  });

  it("손상된 값은 버린다", async () => {
    mockStore.set("clubuptree:accountLink", '{"provider":"naver"}');
    expect(await loadPendingLink()).toBeNull();
    mockStore.set("clubuptree:accountLink", "not json");
    expect(await loadPendingLink()).toBeNull();
  });

  it("지우면 없다", async () => {
    await savePendingLink(VALUE);
    await clearPendingLink();
    expect(await loadPendingLink()).toBeNull();
  });
});
