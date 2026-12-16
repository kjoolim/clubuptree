import {
  addGolfCourses,
  addGolfVenue,
  getCourseHolesDetail,
  getGolfCourseMeta,
  getGolfVenue,
  GolfContribFailed,
  suggestGolfCourseChange,
  upsertClubCourseOverride,
} from "../api";
import { SOL_ID, VALLEY_ID } from "./fixtures";

const mockRpc = jest.fn();
const mockFrom = jest.fn();

jest.mock("../../../lib/supabase/client", () => ({
  getSupabase: () => ({
    rpc: (...args: unknown[]) => mockRpc(...args),
    from: (...args: unknown[]) => mockFrom(...args),
  }),
}));

const C1 = "92000000-0000-4000-8000-000000000001";
const C2 = "92000000-0000-4000-8000-000000000002";

function builder(result: unknown) {
  const b: Record<string, unknown> = {};
  for (const m of ["select", "eq", "order", "limit"]) b[m] = () => b;
  b.maybeSingle = () => Promise.resolve(result);
  b.then = (resolve: (v: unknown) => unknown) => Promise.resolve(result).then(resolve);
  return b;
}

async function failure(p: Promise<unknown>) {
  try {
    await p;
  } catch (e) {
    return e as GolfContribFailed;
  }
  throw new Error("should fail");
}

describe("코스 등록·제안 api (T-049a, 05_API §2.0a)", () => {
  beforeEach(() => {
    mockRpc.mockReset();
    mockFrom.mockReset();
  });

  it("add_golf_courses에 이름 공백을 지워 보내고, 받은 id로 확인 전 코스를 만든다", async () => {
    mockRpc.mockResolvedValue({ data: [C1, C2], error: null });
    const courses = await addGolfCourses(SOL_ID, [
      { name: " 레이크 ", holes: 9, par: 36 },
      { name: "힐", holes: 9, par: 35 },
    ]);
    expect(mockRpc).toHaveBeenCalledWith("add_golf_courses", {
      p_venue_id: SOL_ID,
      p_courses: [
        { name: "레이크", holes: 9, par: 36 },
        { name: "힐", holes: 9, par: 35 },
      ],
    });
    expect(courses).toEqual([
      { id: C1, name: "레이크", holes: 9, par: 36, hole_pars: null, verified: false },
      { id: C2, name: "힐", holes: 9, par: 35, hole_pars: null, verified: false },
    ]);
  });

  it.each([
    [{ message: "RATE_LIMITED" }, "rateLimited"],
    [{ message: "FORBIDDEN" }, "forbidden"],
    [{ message: "VALIDATION_FAILED", details: "has_courses" }, "hasCourses"],
    [{ message: "VALIDATION_FAILED", details: "courses" }, "invalid"],
    [{ message: "boom" }, "failed"],
  ])("서버 오류 %j → %s", async (error, kind) => {
    mockRpc.mockResolvedValue({ data: null, error });
    const e = await failure(addGolfCourses(SOL_ID, [{ name: "A", holes: 9, par: 36 }]));
    expect(e).toBeInstanceOf(GolfContribFailed);
    expect(e.kind).toBe(kind);
  });

  it("add_golf_venue: 스크린은 홀 수를 보내지 않고, DUPLICATE면 이미 있는 id를 알려 준다", async () => {
    mockRpc.mockResolvedValueOnce({ data: C1, error: null });
    const v = await addGolfVenue({
      name: " 골프존 새점 ",
      kind: "screen",
      sido: "경기",
      sigungu: " ",
      holesTotal: 18,
    });
    expect(mockRpc).toHaveBeenCalledWith("add_golf_venue", {
      p_venue: {
        name: "골프존 새점",
        kind: "screen",
        sido: "경기",
        sigungu: null,
        holes_total: null,
      },
    });
    expect(v).toMatchObject({ id: C1, verified: false, courses: [] });

    mockRpc.mockResolvedValueOnce({ data: null, error: { message: "DUPLICATE", details: SOL_ID } });
    const e = await failure(
      addGolfVenue({ name: "솔빛", kind: "field", sido: "경기", sigungu: "양주", holesTotal: 27 }),
    );
    expect(e.kind).toBe("duplicate");
    expect(e.existingId).toBe(SOL_ID);
  });

  it("suggest_golf_course_change: 종류별 payload, 빈 메모는 빼고 보낸다", async () => {
    mockRpc.mockResolvedValue({ data: C1, error: null });
    await suggestGolfCourseChange(SOL_ID, {
      kind: "rename",
      courseId: VALLEY_ID,
      name: " 밸리A ",
      note: " ",
    });
    expect(mockRpc).toHaveBeenLastCalledWith("suggest_golf_course_change", {
      p_venue_id: SOL_ID,
      p_kind: "rename",
      p_payload: { course_id: VALLEY_ID, name: "밸리A" },
    });
    await suggestGolfCourseChange(SOL_ID, { kind: "close_venue", note: "작년 폐업" });
    expect(mockRpc).toHaveBeenLastCalledWith("suggest_golf_course_change", {
      p_venue_id: SOL_ID,
      p_kind: "close_venue",
      p_payload: { note: "작년 폐업" },
    });
    await suggestGolfCourseChange(SOL_ID, { kind: "add_course", name: "숲", holes: 9, par: 36 });
    expect(mockRpc).toHaveBeenLastCalledWith("suggest_golf_course_change", {
      p_venue_id: SOL_ID,
      p_kind: "add_course",
      p_payload: { name: "숲", holes: 9, par: 36 },
    });
  });

  it("getGolfVenue는 운영 중인 코스만 순서대로", async () => {
    mockFrom.mockReturnValue(
      builder({
        data: {
          id: SOL_ID,
          name: "솔빛레이크CC",
          kind: "field",
          sido: "경기",
          sigungu: "양주시",
          holes_total: 27,
          ownership: "대중제",
          verified: true,
          map_url: null,
          status: "open",
          golf_venue_courses: [
            { id: C2, name: "밸리", holes: 9, par: 36, verified: true, status: "active", sort: 1 },
            {
              id: C1,
              name: "레이크",
              holes: 9,
              par: 36,
              verified: false,
              status: "active",
              sort: 0,
            },
            {
              id: VALLEY_ID,
              name: "옛",
              holes: 9,
              par: 36,
              verified: true,
              status: "archived",
              sort: 2,
            },
          ],
        },
        error: null,
      }),
    );
    const v = await getGolfVenue(SOL_ID);
    expect(mockFrom).toHaveBeenCalledWith("golf_venues");
    expect(v?.courses.map((c) => c.name)).toEqual(["레이크", "밸리"]);
    expect(v?.courses[0]).toEqual({ id: C1, name: "레이크", holes: 9, par: 36, verified: false });
  });

  it("upsert_club_course_override에 파·핸디·합 파를 보낸다 (CLU-203)", async () => {
    mockRpc.mockResolvedValue({ data: C1, error: null });
    const id = await upsertClubCourseOverride({
      clubId: "c1111111-1111-4111-8111-111111111111",
      courseId: C1,
      holePars: [3, 4, 5, 4, 3, 4, 5, 4, 4],
      holeHandicaps: [1, 2, 3, 4, 5, 6, 7, 8, 9],
      par: 36,
    });
    expect(id).toBe(C1);
    expect(mockRpc).toHaveBeenCalledWith("upsert_club_course_override", {
      p_club_id: "c1111111-1111-4111-8111-111111111111",
      p_course_id: C1,
      p_hole_pars: [3, 4, 5, 4, 3, 4, 5, 4, 4],
      p_hole_handicaps: [1, 2, 3, 4, 5, 6, 7, 8, 9],
      p_par: 36,
    });
  });

  it("get_course_holes·코스 메타를 읽는다", async () => {
    mockRpc.mockResolvedValue({
      data: {
        course_id: C1,
        holes: 9,
        par: 36,
        hole_pars: [4, 4, 4, 4, 4, 4, 4, 4, 4],
        hole_handicaps: null,
        source: "club_override",
        verified: true,
      },
      error: null,
    });
    const detail = await getCourseHolesDetail(C1, "c1111111-1111-4111-8111-111111111111");
    expect(detail?.source).toBe("club_override");
    expect(mockRpc).toHaveBeenCalledWith("get_course_holes", {
      p_course_id: C1,
      p_club_id: "c1111111-1111-4111-8111-111111111111",
    });

    mockFrom.mockReturnValue(
      builder({
        data: {
          id: C1,
          name: "레이크",
          holes: 9,
          par: 36,
          hole_pars: null,
          venue_id: SOL_ID,
          golf_venues: { id: SOL_ID, name: "솔빛레이크CC", kind: "field" },
        },
        error: null,
      }),
    );
    const meta = await getGolfCourseMeta(C1);
    expect(meta).toEqual({
      id: C1,
      name: "레이크",
      holes: 9,
      par: 36,
      holePars: null,
      venueId: SOL_ID,
      venueName: "솔빛레이크CC",
      venueKind: "field",
    });
  });
});
