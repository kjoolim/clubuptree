import { acceptInvite } from "../acceptApi";

const mockRpc = jest.fn();

jest.mock("../../../lib/supabase/client", () => ({
  getSupabase: () => ({ rpc: (...args: unknown[]) => mockRpc(...args) }),
}));

describe("acceptInvite (T-065)", () => {
  beforeEach(() => mockRpc.mockReset());

  it("회칙 버전 id를 넘겨 가입한다", async () => {
    mockRpc.mockResolvedValue({
      data: {
        club_id: "c1111111-1111-4111-8111-111111111111",
        status: "active",
        restored: false,
      },
      error: null,
    });
    await expect(
      acceptInvite({
        code: "AB2CD3",
        displayName: "김회원",
        bylawVersionId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1",
      }),
    ).resolves.toEqual({
      club_id: "c1111111-1111-4111-8111-111111111111",
      status: "active",
      restored: false,
    });
    expect(mockRpc).toHaveBeenCalledWith("accept_invite", {
      p_code: "AB2CD3",
      p_display_name: "김회원",
      p_bylaw_version_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1",
    });
  });
});
