import { getGolfStartDefaults, GOLF_START_DEFAULTS, updateGolfStartDefaults } from "../api";

const CLUB = "c1111111-1111-4111-8111-111111111111";
const mockRpc = jest.fn();
const mockMaybeSingle = jest.fn();
const mockSelect = jest.fn();

jest.mock("../../../lib/supabase/client", () => ({
  getSupabase: () => ({
    rpc: (...args: unknown[]) => mockRpc(...args),
    from: () => ({
      select: (...args: unknown[]) => {
        mockSelect(...args);
        return { eq: () => ({ maybeSingle: () => mockMaybeSingle() }) };
      },
    }),
  }),
}));

const row = {
  golf_tee_interval_min: 8,
  golf_gender_mix_default: "any",
  golf_split_min_groups: 6,
  golf_course_labels: ["동", "서"],
};

describe("골프 출발 기본값 API (FR-B18)", () => {
  beforeEach(() => jest.clearAllMocks());

  it("club_settings의 골프 기본값을 읽는다", async () => {
    mockMaybeSingle.mockResolvedValue({ data: row, error: null });
    await expect(getGolfStartDefaults(CLUB)).resolves.toEqual({
      teeIntervalMin: 8,
      genderMixDefault: "any",
      splitMinGroups: 6,
      courseLabels: ["동", "서"],
    });
    expect(mockSelect).toHaveBeenCalledWith(
      "golf_tee_interval_min,golf_split_min_groups,golf_course_labels,golf_gender_mix_default",
    );
  });

  it("설정 행이 없으면 문서 기본값(7분·5조·OUT/IN)", async () => {
    mockMaybeSingle.mockResolvedValue({ data: null, error: null });
    await expect(getGolfStartDefaults(CLUB)).resolves.toEqual(GOLF_START_DEFAULTS);
  });

  it("코스 이름이 2개가 아니면 응답 검증에서 막는다", async () => {
    mockMaybeSingle.mockResolvedValue({
      data: { ...row, golf_course_labels: ["OUT"] },
      error: null,
    });
    await expect(getGolfStartDefaults(CLUB)).rejects.toThrow();
  });

  it("바꾼 값만 update_club_settings로 보낸다 (코스 이름은 앞뒤 공백 제거)", async () => {
    mockRpc.mockResolvedValue({ data: { ...row, join_mode: "auto" }, error: null });
    await updateGolfStartDefaults(CLUB, { courseLabels: [" 동 ", "서"] });
    expect(mockRpc).toHaveBeenCalledWith("update_club_settings", {
      p_club_id: CLUB,
      p_patch: { golf_course_labels: ["동", "서"] },
    });
    await updateGolfStartDefaults(CLUB, { teeIntervalMin: 9, splitMinGroups: 4 });
    expect(mockRpc).toHaveBeenLastCalledWith("update_club_settings", {
      p_club_id: CLUB,
      p_patch: { golf_tee_interval_min: 9, golf_split_min_groups: 4 },
    });
  });

  it("RPC 오류는 그대로 던진다", async () => {
    mockRpc.mockResolvedValue({ data: null, error: new Error("FORBIDDEN") });
    await expect(updateGolfStartDefaults(CLUB, { teeIntervalMin: 9 })).rejects.toThrow("FORBIDDEN");
  });
});
