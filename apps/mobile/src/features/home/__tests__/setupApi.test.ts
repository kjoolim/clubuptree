import { getClubSetupStatus } from "../setupApi";

const CLUB = "c1111111-1111-4111-8111-111111111111";
const mockCounts: Record<string, number> = {};
const mockFilters: Record<string, unknown[][]> = {};
let mockOperationMode = "invite";

jest.mock("../../../lib/supabase/client", () => ({
  getSupabase: () => ({
    from: (table: string) => {
      const filters: unknown[][] = [];
      mockFilters[table] = filters;
      if (table === "club_settings") {
        const result = { data: { operation_mode: mockOperationMode }, error: null };
        const chain = {
          select: (...args: unknown[]) => {
            filters.push(["select", ...args]);
            return chain;
          },
          eq: (...args: unknown[]) => {
            filters.push(["eq", ...args]);
            return chain;
          },
          single: () => Promise.resolve(result),
          then: (resolve: (v: typeof result) => unknown) => Promise.resolve(result).then(resolve),
        };
        return chain;
      }
      const result = { count: mockCounts[table], error: null };
      const chain = {
        select: (...args: unknown[]) => {
          filters.push(["select", ...args]);
          return chain;
        },
        eq: (...args: unknown[]) => {
          filters.push(["eq", ...args]);
          return chain;
        },
        is: (...args: unknown[]) => {
          filters.push(["is", ...args]);
          return chain;
        },
        then: (resolve: (v: typeof result) => unknown) => Promise.resolve(result).then(resolve),
      };
      return chain;
    },
  }),
}));

describe("getClubSetupStatus (SCR-101a, T-007b ③)", () => {
  beforeEach(() => {
    mockOperationMode = "invite";
  });

  it.each([
    [
      { club_places: 0, events: 0, club_members: 1 },
      { place: false, event: false, members: false },
    ],
    [
      { club_places: 1, events: 1, club_members: 2 },
      { place: true, event: true, members: true },
    ],
    [
      { club_places: 3, events: 0, club_members: 1 },
      { place: true, event: false, members: false },
    ],
  ])("서버 개수 %j로 단계를 판단한다", async (counts, expected) => {
    Object.assign(mockCounts, counts);
    const status = await getClubSetupStatus(CLUB);
    expect(status.steps).toEqual({ club: true, ...expected });
    expect(status.memberCount).toBe(counts.club_members);
    expect(status.operationMode).toBe("invite");
  });

  it("명부 운영 모드를 함께 돌려준다", async () => {
    mockOperationMode = "roster";
    Object.assign(mockCounts, { club_places: 0, events: 0, club_members: 1 });
    const status = await getClubSetupStatus(CLUB);
    expect(status.operationMode).toBe("roster");
  });

  it("보관한 장소는 빼고, 활동 중인 회원(명부 회원 포함)만 센다", async () => {
    Object.assign(mockCounts, { club_places: 0, events: 0, club_members: 0 });
    await getClubSetupStatus(CLUB);
    expect(mockFilters.club_places).toContainEqual(["is", "archived_at", null]);
    expect(mockFilters.club_members).toContainEqual(["eq", "status", "active"]);
    expect(mockFilters.events).toContainEqual(["eq", "club_id", CLUB]);
  });
});
