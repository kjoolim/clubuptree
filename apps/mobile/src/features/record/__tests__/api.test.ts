import { listMyEloDeltas, listRecordFeed } from "../api";

const mockFrom = jest.fn();

jest.mock("../../../lib/supabase/client", () => ({
  getSupabase: () => ({ from: (...args: unknown[]) => mockFrom(...args) }),
}));

const CLUB = "c1111111-1111-4111-8111-111111111111";
const ME = "a0000000-0000-4000-8000-000000000001";
const MATCH = "d1111111-1111-4111-8111-111111111111";

function builder(result: unknown, calls: unknown[][]) {
  const b: Record<string, unknown> = {};
  for (const m of ["select", "eq", "in", "order", "limit"]) {
    b[m] = (...args: unknown[]) => {
      calls.push([m, ...args]);
      return b;
    };
  }
  b.then = (resolve: (v: unknown) => unknown) => Promise.resolve(result).then(resolve);
  return b;
}

describe("record api (T-035a)", () => {
  beforeEach(() => mockFrom.mockReset());

  it("listRecordFeed: 내가 참가한 경기만 거르고(!inner), 참가자 전원은 그대로 받는다", async () => {
    const calls: unknown[][] = [];
    const row = {
      id: MATCH,
      sport: "jokgu",
      status: "confirmed",
      played_at: "2026-12-10T07:10:00Z",
      entered_by: ME,
      auto_confirm_at: null,
      me: [{ user_id: ME }],
      match_participants: [{ user_id: ME, side: 1, result: "1" }],
      jokgu_sets: [{ set_no: 1, side1: 15, side2: 9 }],
      golf_rounds: null,
      golf_scores: [],
    };
    mockFrom.mockReturnValue(builder({ data: [row], error: null }, calls));
    const feed = await listRecordFeed(CLUB, ME);
    expect(mockFrom).toHaveBeenCalledWith("matches");
    const select = calls.find((c) => c[0] === "select")?.[1] as string;
    expect(select).toContain("me:match_participants!inner(user_id)");
    expect(select).toContain("match_participants(user_id,side,result)");
    expect(calls).toContainEqual(["eq", "me.user_id", ME]);
    expect(calls).toContainEqual(["eq", "club_id", CLUB]);
    expect(calls).toContainEqual(["limit", 20]);
    expect(feed[0]?.match_participants[0]?.result).toBe(1);
  });

  it("listRecordFeed: 오류는 던진다", async () => {
    mockFrom.mockReturnValue(builder({ data: null, error: new Error("rls") }, []));
    await expect(listRecordFeed(CLUB, ME)).rejects.toThrow("rls");
  });

  it("listMyEloDeltas: 경기가 없으면 조회하지 않고, 있으면 경기별 변동을 돌려준다", async () => {
    await expect(listMyEloDeltas(CLUB, ME, [])).resolves.toEqual({});
    expect(mockFrom).not.toHaveBeenCalled();
    const calls: unknown[][] = [];
    mockFrom.mockReturnValue(
      builder({ data: [{ match_id: MATCH, delta: "-9.4" }], error: null }, calls),
    );
    await expect(listMyEloDeltas(CLUB, ME, [MATCH])).resolves.toEqual({ [MATCH]: -9.4 });
    expect(calls).toContainEqual(["eq", "metric", "elo"]);
    expect(calls).toContainEqual(["in", "match_id", [MATCH]]);
  });
});
