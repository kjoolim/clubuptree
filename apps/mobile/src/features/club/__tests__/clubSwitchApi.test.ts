import { clubColors } from "../../../ui/tokens";
import { defaultEmblemColor, listClubSwitchCards } from "../clubSwitchApi";

const mockRpc = jest.fn();
const mockIn = jest.fn();
const mockSelect = jest.fn(() => ({ in: mockIn }));
const mockFrom = jest.fn(() => ({ select: mockSelect }));

jest.mock("../../../lib/supabase/client", () => ({
  getSupabase: () => ({ rpc: mockRpc, from: mockFrom }),
}));

describe("listClubSwitchCards (SCR-005a)", () => {
  beforeEach(() => {
    mockRpc.mockReset();
    mockFrom.mockClear();
    mockSelect.mockClear();
    mockIn.mockReset();
  });

  it("RPC 응답을 검증하고 clubs.theme_color를 보강한다", async () => {
    mockRpc.mockResolvedValue({
      data: [
        {
          id: "c1111111-1111-4111-8111-111111111111",
          name: "굿샷",
          sport: "golf",
          role: "owner",
          level: 3,
          next_event: {
            title: "월례회",
            starts_at: "2099-01-01T00:00:00Z",
            place_name: null,
          },
          unanswered_event_count: 1,
          pending_join_count: 0,
        },
      ],
      error: null,
    });
    mockIn.mockResolvedValue({
      data: [{ id: "c1111111-1111-4111-8111-111111111111", theme_color: "#1f5f8b" }],
      error: null,
    });

    const rows = await listClubSwitchCards();
    expect(mockRpc).toHaveBeenCalledWith("list_club_switch_cards");
    expect(mockFrom).toHaveBeenCalledWith("clubs");
    expect(rows).toHaveLength(1);
    expect(rows[0]?.name).toBe("굿샷");
    expect(rows[0]?.unanswered_event_count).toBe(1);
    expect(rows[0]?.theme_color).toBe("#1f5f8b");
  });

  it("theme_color가 없으면 종목 기본 색을 쓴다", async () => {
    mockRpc.mockResolvedValue({
      data: [
        {
          id: "c2222222-2222-4222-8222-222222222222",
          name: "족구",
          sport: "jokgu",
          role: "member",
          level: 1,
          next_event: null,
          unanswered_event_count: 0,
          pending_join_count: 0,
        },
      ],
      error: null,
    });
    mockIn.mockResolvedValue({ data: [], error: null });

    const rows = await listClubSwitchCards();
    expect(rows[0]?.theme_color).toBe(defaultEmblemColor("jokgu"));
  });

  it("오류면 던진다", async () => {
    mockRpc.mockResolvedValue({ data: null, error: { message: "FORBIDDEN" } });
    await expect(listClubSwitchCards()).rejects.toEqual({ message: "FORBIDDEN" });
  });

  it("종목별 기본 엠블럼 색은 클럽 테마 팔레트다", () => {
    expect(defaultEmblemColor("golf")).toBe(clubColors[0].hex);
    expect(defaultEmblemColor("jokgu")).toBe(clubColors[1].hex);
    expect(defaultEmblemColor("badminton")).toBe(clubColors[3].hex);
  });
});
