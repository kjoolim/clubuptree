import { getNextEvent } from "../api";

const mockRpc = jest.fn();
const mockFrom = jest.fn();

jest.mock("../../../lib/supabase/client", () => ({
  getSupabase: () => ({
    rpc: (...args: unknown[]) => mockRpc(...args),
    from: (...args: unknown[]) => mockFrom(...args),
  }),
}));

const CLUB = "c1111111-1111-4111-8111-111111111111";
const PAST = "e0000000-0000-4000-8000-000000000001";
const NEXT = "e0000000-0000-4000-8000-000000000002";
const NOW = Date.parse("2026-12-11T00:00:00Z");

const row = (id: string, starts_at: string, ends_at: string | null) => ({
  id,
  title: id === NEXT ? "토요일 정기 모임" : "지난 모임",
  starts_at,
  ends_at,
  place_name: null,
  capacity: null,
  going_count: 0,
});

describe("getNextEvent (T-021b)", () => {
  beforeEach(() => {
    mockRpc.mockReset();
    mockFrom.mockReset();
    // getEventDetail이 events 골프 열을 보강한다 (없으면 null)
    mockFrom.mockReturnValue({
      select: () => ({
        eq: () => ({
          maybeSingle: () => Promise.resolve({ data: null, error: null }),
        }),
      }),
    });
  });

  it("하루 전부터 일정을 불러와 끝나지 않은 첫 일정의 상세를 돌려준다", async () => {
    mockRpc.mockImplementation((fn: string) => {
      if (fn === "list_club_events") {
        return Promise.resolve({
          data: [
            row(PAST, "2026-12-10T06:00:00Z", "2026-12-10T09:00:00Z"),
            row(NEXT, "2026-12-12T06:00:00Z", null),
          ],
          error: null,
        });
      }
      return Promise.resolve({
        data: {
          event: {
            id: NEXT,
            club_id: CLUB,
            title: "토요일 정기 모임",
            starts_at: "2026-12-12T06:00:00Z",
            kind: "regular",
          },
          my_rsvp: null,
          going: [],
          going_count: 0,
          waitlist_count: 0,
        },
        error: null,
      });
    });
    const next = await getNextEvent(CLUB, NOW);
    expect(mockRpc).toHaveBeenNthCalledWith(1, "list_club_events", {
      p_club_id: CLUB,
      p_from: "2026-12-10T00:00:00.000Z",
    });
    expect(mockRpc).toHaveBeenNthCalledWith(2, "get_event_detail", { p_event_id: NEXT });
    expect(mockFrom).toHaveBeenCalledWith("events");
    expect(next?.event.title).toBe("토요일 정기 모임");
  });

  it("남은 일정이 없으면 상세를 부르지 않고 null", async () => {
    mockRpc.mockResolvedValue({ data: [], error: null });
    await expect(getNextEvent(CLUB, NOW)).resolves.toBeNull();
    expect(mockRpc).toHaveBeenCalledTimes(1);
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it("조회 오류는 그대로 던진다", async () => {
    mockRpc.mockResolvedValue({ data: null, error: { message: "FORBIDDEN" } });
    await expect(getNextEvent(CLUB, NOW)).rejects.toEqual({ message: "FORBIDDEN" });
  });
});
