import {
  archivePlace,
  countFuturePlaceEvents,
  listPlaces,
  setDefaultPlace,
  upsertPlace,
} from "../api";

const mockRpc = jest.fn();
const mockFrom = jest.fn();

jest.mock("../../../lib/supabase/client", () => ({
  getSupabase: () => ({
    rpc: (...args: unknown[]) => mockRpc(...args),
    from: (...args: unknown[]) => mockFrom(...args),
  }),
}));

const CLUB = "c1111111-1111-4111-8111-111111111111";
const PLACE = "f1111111-1111-4111-8111-111111111111";

/** supabase-js 쿼리 빌더 흉내: 어떤 메서드를 불러도 자신을 돌려주고, await하면 result */
function builder(result: unknown, calls: unknown[][] = []) {
  const b: Record<string, unknown> = {};
  for (const m of ["select", "eq", "gt", "not", "order"]) {
    b[m] = (...args: unknown[]) => {
      calls.push([m, ...args]);
      return b;
    };
  }
  b.then = (resolve: (v: unknown) => unknown) => Promise.resolve(result).then(resolve);
  return b;
}

describe("places api (T-020b)", () => {
  beforeEach(() => {
    mockRpc.mockReset();
    mockFrom.mockReset();
  });

  it("listPlaces: 클럽 장소를 기본 먼저 읽고 zod로 검증한다", async () => {
    const calls: unknown[][] = [];
    const row = {
      id: PLACE,
      club_id: CLUB,
      name: "솔빛CC",
      map_url: null,
      note: null,
      course_labels: ["OUT", "IN"],
      golf_venue_id: null,
      golf_venue: null,
      is_default: true,
      sort: 0,
      archived_at: null,
    };
    mockFrom.mockReturnValue(builder({ data: [row], error: null }, calls));
    await expect(listPlaces(CLUB)).resolves.toEqual([row]);
    expect(mockFrom).toHaveBeenCalledWith("club_places");
    expect(calls).toContainEqual(["eq", "club_id", CLUB]);
    expect(calls).toContainEqual(["order", "is_default", { ascending: false }]);
  });

  it("listPlaces: 오류를 그대로 던진다", async () => {
    mockFrom.mockReturnValue(builder({ data: null, error: new Error("rls") }));
    await expect(listPlaces(CLUB)).rejects.toThrow("rls");
  });

  it("upsertPlace·setDefaultPlace·archivePlace RPC 인자", async () => {
    mockRpc.mockResolvedValue({ data: PLACE, error: null });
    await expect(
      upsertPlace(
        { club_id: CLUB, name: " 솔빛CC ", map_url: null, note: null, course_labels: null },
        true,
      ),
    ).resolves.toBe(PLACE);
    expect(mockRpc).toHaveBeenCalledWith("upsert_place", {
      p_place: {
        club_id: CLUB,
        name: "솔빛CC",
        map_url: null,
        note: null,
        course_labels: null,
        golf_venue_id: null,
      },
      p_apply_to_future: true,
    });

    mockRpc.mockResolvedValue({ data: null, error: null });
    await setDefaultPlace(PLACE);
    expect(mockRpc).toHaveBeenLastCalledWith("set_default_place", {
      p_place_id: PLACE,
      p_apply_to_future: false,
    });
    await archivePlace(PLACE);
    expect(mockRpc).toHaveBeenLastCalledWith("archive_place", { p_place_id: PLACE });
  });

  it("RPC 오류는 던진다", async () => {
    mockRpc.mockResolvedValue({ data: null, error: new Error("FORBIDDEN") });
    await expect(archivePlace(PLACE)).rejects.toThrow("FORBIDDEN");
    await expect(setDefaultPlace(PLACE, true)).rejects.toThrow("FORBIDDEN");
    await expect(
      upsertPlace({ club_id: CLUB, name: "a", map_url: null, note: null, course_labels: null }),
    ).rejects.toThrow("FORBIDDEN");
  });

  it("countFuturePlaceEvents: 미래·그 장소·따로 바꾸지 않은 일정만 센다", async () => {
    const calls: unknown[][] = [];
    mockFrom.mockReturnValue(builder({ count: 5, error: null }, calls));
    const now = new Date("2026-12-11T00:00:00Z");
    await expect(countFuturePlaceEvents(CLUB, PLACE, now)).resolves.toBe(5);
    expect(mockFrom).toHaveBeenCalledWith("events");
    expect(calls).toEqual(
      expect.arrayContaining([
        ["select", "id", { count: "exact", head: true }],
        ["eq", "place_id", PLACE],
        ["gt", "starts_at", "2026-12-11T00:00:00.000Z"],
        ["not", "overridden", "cs", "{place}"],
      ]),
    );
    mockFrom.mockReturnValue(builder({ count: null, error: null }));
    await expect(countFuturePlaceEvents(CLUB, PLACE, now)).resolves.toBe(0);
  });
});
