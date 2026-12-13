import {
  activateBylaw,
  getClubBylaw,
  listBylawVersions,
  parseBylawTextRpc,
  saveBylawDraft,
  searchBylaws,
} from "../api";

const mockRpc = jest.fn();

jest.mock("../../../lib/supabase/client", () => ({
  getSupabase: () => ({ rpc: (...args: unknown[]) => mockRpc(...args) }),
}));

const CLUB = "c1111111-1111-4111-8111-111111111111";
const VER = "a1111111-1111-4111-8111-111111111111";

describe("bylaws api (T-064)", () => {
  beforeEach(() => {
    mockRpc.mockReset();
  });

  it("saveBylawDraft는 version id를 돌려준다", async () => {
    mockRpc.mockResolvedValue({ data: VER, error: null });
    await expect(
      saveBylawDraft(CLUB, [{ number: "제1조", title: "목적", body: "친목" }], "첫 회칙"),
    ).resolves.toBe(VER);
    expect(mockRpc).toHaveBeenCalledWith("save_bylaw_draft", {
      p_club_id: CLUB,
      p_articles: [{ number: "제1조", title: "목적", body: "친목" }],
      p_reason: "첫 회칙",
    });
  });

  it("getClubBylaw은 버전과 조를 파싱한다", async () => {
    mockRpc.mockResolvedValue({
      data: {
        version: {
          id: VER,
          club_id: CLUB,
          version_no: 1,
          status: "active",
          reason: null,
          effective_at: "2026-06-01T00:00:00.000Z",
          created_at: "2026-06-01T00:00:00.000Z",
        },
        articles: [
          { id: "b1111111-1111-4111-8111-111111111111", chapter: "제1장 총칙", ord: 1, number: "제1조", title: "목적", body: "친목" },
        ],
      },
      error: null,
    });
    const row = await getClubBylaw(CLUB);
    expect(row.version?.version_no).toBe(1);
    expect(row.articles[0]?.title).toBe("목적");
    expect(mockRpc).toHaveBeenCalledWith("get_club_bylaw", {
      p_club_id: CLUB,
      p_version_id: null,
    });
  });

  it("listBylawVersions는 p_club_id로 목록을 받는다", async () => {
    mockRpc.mockResolvedValue({
      data: [{ id: VER, version_no: 1, status: "active" }],
      error: null,
    });
    await expect(listBylawVersions(CLUB)).resolves.toHaveLength(1);
    expect(mockRpc).toHaveBeenCalledWith("list_bylaw_versions", { p_club_id: CLUB });
  });

  it("searchBylaws는 히트를 파싱한다", async () => {
    mockRpc.mockResolvedValue({
      data: [{ id: "b1111111-1111-4111-8111-111111111111", number: "제1조", title: "목적", chapter: "제1장 총칙", snippet: "친목" }],
      error: null,
    });
    await expect(searchBylaws(CLUB, "친목")).resolves.toHaveLength(1);
    expect(mockRpc).toHaveBeenCalledWith("search_bylaws", { p_club_id: CLUB, p_query: "친목" });
  });

  it("parseBylawTextRpc는 p_text를 넘긴다", async () => {
    mockRpc.mockResolvedValue({
      data: { articles: [{ chapter: null, ord: 1, number: "제1조", title: "목적", body: "친목" }], warnings: [] },
      error: null,
    });
    await expect(parseBylawTextRpc("제1조(목적) 친목")).resolves.toMatchObject({
      articles: [{ number: "제1조" }],
    });
    expect(mockRpc).toHaveBeenCalledWith("parse_bylaw_text", { p_text: "제1조(목적) 친목" });
  });

  it("activateBylaw은 오류를 던진다", async () => {
    mockRpc.mockResolvedValue({ data: null, error: { message: "FORBIDDEN" } });
    await expect(activateBylaw(VER)).rejects.toEqual({ message: "FORBIDDEN" });
    expect(mockRpc).toHaveBeenCalledWith("activate_bylaw", { p_version_id: VER });
  });
});
