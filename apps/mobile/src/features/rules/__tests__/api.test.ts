import { ackLocalRules, searchRules, upsertLocalRule } from "../api";

const mockRpc = jest.fn();

jest.mock("../../../lib/supabase/client", () => ({
  getSupabase: () => ({ rpc: (...args: unknown[]) => mockRpc(...args) }),
}));

describe("rules api (T-061·T-062)", () => {
  beforeEach(() => {
    mockRpc.mockReset();
  });

  it("search_rules RPC 결과를 zod로 검증한다", async () => {
    mockRpc.mockResolvedValue({
      data: [
        {
          id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
          source: "local",
          title: "우리 클럽 오비",
          snippet: "특설티",
          ref_code: "Rule 18.2",
          edition: null,
          overrides_official: true,
        },
      ],
      error: null,
    });
    const rows = await searchRules({
      clubId: "c1111111-1111-4111-8111-111111111111",
      query: "오비",
      sport: "golf",
    });
    expect(mockRpc).toHaveBeenCalledWith("search_rules", {
      p_club: "c1111111-1111-4111-8111-111111111111",
      p_query: "오비",
      p_sport: "golf",
    });
    expect(rows[0]?.source).toBe("local");
    expect(rows[0]?.overrides_official).toBe(true);
  });

  it("upsert_local_rule RPC 결과를 zod로 검증한다", async () => {
    mockRpc.mockResolvedValue({
      data: { rule_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1", version: 2 },
      error: null,
    });
    const saved = await upsertLocalRule("c1111111-1111-4111-8111-111111111111", {
      title: "컨시드(OK) 거리",
      body: "퍼터 한 클럽",
      scope: ["screen", "field"],
    });
    expect(mockRpc).toHaveBeenCalledWith("upsert_local_rule", {
      p_club: "c1111111-1111-4111-8111-111111111111",
      p_rule: {
        title: "컨시드(OK) 거리",
        body: "퍼터 한 클럽",
        scope: ["screen", "field"],
      },
    });
    expect(saved.version).toBe(2);
  });

  it("ack_local_rules RPC를 호출한다", async () => {
    mockRpc.mockResolvedValue({
      data: { acked_version_at: "2026-06-01T00:00:00.000Z" },
      error: null,
    });
    await ackLocalRules("c1111111-1111-4111-8111-111111111111");
    expect(mockRpc).toHaveBeenCalledWith("ack_local_rules", {
      p_club: "c1111111-1111-4111-8111-111111111111",
    });
  });
});
