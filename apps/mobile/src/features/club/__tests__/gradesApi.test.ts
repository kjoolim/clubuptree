import { getBmSettings, setMemberGrade, updateBmSettings } from "../gradesApi";

const mockFrom = jest.fn();
const mockRpc = jest.fn();

jest.mock("../../../lib/supabase/client", () => ({
  getSupabase: () => ({ from: (...a: unknown[]) => mockFrom(...a), rpc: (...a: unknown[]) => mockRpc(...a) }),
}));

describe("gradesApi (T-130, FR-I01·I02)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("getBmSettings는 club_settings bm_*를 zod로 검증한다", async () => {
    const row = {
      bm_formats: [
        { id: "25x1", label: "25점 1게임", points: 25, games_to_win: 1, deuce_cap: 30 },
      ],
      bm_grades: ["S", "A"],
      bm_rules: {
        queue_modes: ["solo", "pair"],
        max_grade_gap: 1,
        max_consecutive: 2,
        call_timeout_min: 3,
        game_overtime_min: 25,
        auto_close_hours: 2,
        require_score: false,
      },
    };
    mockFrom.mockReturnValue({
      select: () => ({
        eq: () => ({
          single: () => Promise.resolve({ data: row, error: null }),
        }),
      }),
    });
    await expect(getBmSettings("c1111111-1111-4111-8111-111111111111")).resolves.toEqual(row);
  });

  it("updateBmSettings는 update_club_settings RPC를 쓴다", async () => {
    const row = {
      bm_formats: [{ id: "x", label: "x", points: 21, games_to_win: 1, deuce_cap: 30 }],
      bm_grades: ["A"],
      bm_rules: {
        queue_modes: ["solo" as const],
        max_grade_gap: 0,
        max_consecutive: 1,
        call_timeout_min: 3,
        game_overtime_min: 25,
        auto_close_hours: 2,
        require_score: false,
      },
    };
    mockRpc.mockResolvedValue({ data: row, error: null });
    const next = await updateBmSettings("c1111111-1111-4111-8111-111111111111", {
      bm_grades: ["A"],
    });
    expect(mockRpc).toHaveBeenCalledWith("update_club_settings", {
      p_club_id: "c1111111-1111-4111-8111-111111111111",
      p_patch: { bm_grades: ["A"] },
    });
    expect(next.bm_grades).toEqual(["A"]);
  });

  it("setMemberGrade는 set_member_grade RPC를 쓴다", async () => {
    mockRpc.mockResolvedValue({ data: null, error: null });
    await setMemberGrade({
      clubId: "c1111111-1111-4111-8111-111111111111",
      userId: "u1111111-1111-4111-8111-111111111111",
      grade: "A",
      regionNote: "화성 A",
    });
    expect(mockRpc).toHaveBeenCalledWith("set_member_grade", {
      p_club_id: "c1111111-1111-4111-8111-111111111111",
      p_user_id: "u1111111-1111-4111-8111-111111111111",
      p_grade: "A",
      p_region_note: "화성 A",
    });
  });
});
