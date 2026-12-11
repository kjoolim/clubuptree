import { __setSupabaseForTest } from "../../../lib/supabase/client";
import { revokeAward } from "../api";

const GRANT = "g1111111-1111-4111-8111-111111111111";

describe("revokeAward (T-048)", () => {
  afterEach(() => __setSupabaseForTest(null));

  it("사유를 다듬어 revoke_award RPC로 보낸다", async () => {
    const rpc = jest.fn(async () => ({ data: null, error: null }));
    __setSupabaseForTest({ rpc } as never);
    await revokeAward(GRANT, "  잘못 확정했어요  ");
    expect(rpc).toHaveBeenCalledWith("revoke_award", {
      p_grant_id: GRANT,
      p_reason: "잘못 확정했어요",
    });
  });

  it("빈 사유는 보내지 않는다", async () => {
    const rpc = jest.fn(async () => ({ data: null, error: null }));
    __setSupabaseForTest({ rpc } as never);
    await expect(revokeAward(GRANT, "   ")).rejects.toThrow();
    expect(rpc).not.toHaveBeenCalled();
  });
});
