import { searchRules } from "../api";

const mockRpc = jest.fn();

jest.mock("../../../lib/supabase/client", () => ({
  getSupabase: () => ({ rpc: (...args: unknown[]) => mockRpc(...args) }),
}));

describe("rules api (T-061)", () => {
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
});
