import { copySeriesNextYear, getSeriesPlan, updateSeriesPlan } from "../planApi";

const mockRpc = jest.fn();

jest.mock("../../../lib/supabase/client", () => ({
  getSupabase: () => ({ rpc: (...args: unknown[]) => mockRpc(...args) }),
}));

const SERIES = "a1111111-1111-4111-8111-111111111111";
const EVENT = "e1111111-1111-4111-8111-111111111111";

const plan = {
  series: {
    id: SERIES,
    club_id: "c1111111-1111-4111-8111-111111111111",
    rrule: "FREQ=MONTHLY;BYDAY=3SU",
    dtstart_local: "2030-01-01T07:30:00",
    tz: "Asia/Seoul",
    until_date: "2030-12-31",
    max_count: null,
    title: "굿샷 월례회",
    place_name: "솔빛CC",
    season_label: null,
    ended_at: null,
    next_of: null,
    next_series_id: null,
  },
  items: [
    {
      event_id: EVENT,
      series_index: 1,
      starts_at: "2030-01-19T22:30:00+00:00",
      place_id: null,
      place_name: "솔빛CC",
      place_url: null,
      tee_time: null,
      cancelled: false,
      overridden: [],
      has_records: false,
    },
  ],
};

describe("planApi (FR-A33)", () => {
  beforeEach(() => mockRpc.mockReset());

  it("get_series_plan 응답을 검증해 돌려준다", async () => {
    mockRpc.mockResolvedValue({ data: plan, error: null });
    await expect(getSeriesPlan(SERIES)).resolves.toEqual(plan);
    expect(mockRpc).toHaveBeenCalledWith("get_series_plan", { p_series_id: SERIES });
  });

  it("응답 모양이 다르면 실패한다", async () => {
    mockRpc.mockResolvedValue({ data: { series: {}, items: [] }, error: null });
    await expect(getSeriesPlan(SERIES)).rejects.toThrow();
  });

  it("update_series_plan에 회차 목록을 한 번에 보낸다", async () => {
    mockRpc.mockResolvedValue({
      data: { updated: 1, cancelled: 1, skipped_with_records: 0 },
      error: null,
    });
    const items = [
      { event_id: EVENT, place_id: null, place_name: "임시", place_url: null },
      { event_id: "e2222222-2222-4222-8222-222222222222", cancel: true as const },
    ];
    await expect(updateSeriesPlan(SERIES, items)).resolves.toEqual({
      updated: 1,
      cancelled: 1,
      skipped_with_records: 0,
    });
    expect(mockRpc).toHaveBeenCalledWith("update_series_plan", {
      p_series_id: SERIES,
      p_items: items,
    });
  });

  it("빈 목록·모르는 항목은 보내지 않는다", async () => {
    await expect(updateSeriesPlan(SERIES, [])).rejects.toThrow();
    await expect(
      updateSeriesPlan(SERIES, [{ event_id: EVENT, title: "x" } as never]),
    ).rejects.toThrow();
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it("오류는 그대로 던진다", async () => {
    mockRpc.mockResolvedValue({ data: null, error: { message: "FORBIDDEN" } });
    await expect(updateSeriesPlan(SERIES, [{ event_id: EVENT, cancel: true }])).rejects.toEqual({
      message: "FORBIDDEN",
    });
  });

  it("copy_series_next_year", async () => {
    mockRpc.mockResolvedValue({ data: { series_id: SERIES, event_ids: [EVENT] }, error: null });
    await expect(copySeriesNextYear(SERIES, true)).resolves.toEqual({
      series_id: SERIES,
      event_ids: [EVENT],
    });
    expect(mockRpc).toHaveBeenCalledWith("copy_series_next_year", {
      p_series_id: SERIES,
      p_carry_month_places: true,
    });
  });
});
