import {
  findJokguTeamSheet,
  getCourseHolePars,
  getCourseHoles,
  getJokguClubRules,
  listEloRatings,
  setGolfRoundCourses,
  submitGolfRound,
  submitJokguMatch,
} from "../api";
import { __setSupabaseForTest } from "../../../lib/supabase/client";

describe("matches api", () => {
  afterEach(() => {
    __setSupabaseForTest(null);
  });

  it("VALIDATION_FAILED maps error name", async () => {
    __setSupabaseForTest({
      rpc: async () => ({ data: null, error: { message: "VALIDATION_FAILED" } }),
    } as never);
    await expect(
      submitJokguMatch({
        club_id: "11111111-1111-4111-8111-111111111111",
        side1: ["11111111-1111-4111-8111-111111111111"],
        side2: ["22222222-2222-4222-8222-222222222222"],
        sets: [{ s1: 15, s2: 14 }],
        idempotency_key: "33333333-3333-4333-8333-333333333333",
      }),
    ).rejects.toMatchObject({ name: "VALIDATION_FAILED" });
  });

  it("submitGolfRound calls rpc and returns match id", async () => {
    const rpc = jest.fn(async () => ({
      data: "44444444-4444-4444-8444-444444444444",
      error: null,
    }));
    __setSupabaseForTest({ rpc } as never);
    const id = await submitGolfRound({
      club_id: "11111111-1111-4111-8111-111111111111",
      round_kind: "screen",
      course_name: "Test CC",
      holes: 18,
      par: 72,
      scores: [{ user_id: "11111111-1111-4111-8111-111111111111", gross: 90 }],
      idempotency_key: "33333333-3333-4333-8333-333333333333",
    });
    expect(id).toBe("44444444-4444-4444-8444-444444444444");
    expect(rpc).toHaveBeenCalledWith("submit_golf_round", {
      p_payload: expect.objectContaining({ course_name: "Test CC" }),
    });
  });

  it("submitGolfRound VALIDATION_FAILED maps error name", async () => {
    __setSupabaseForTest({
      rpc: async () => ({ data: null, error: { message: "VALIDATION_FAILED" } }),
    } as never);
    await expect(
      submitGolfRound({
        club_id: "11111111-1111-4111-8111-111111111111",
        round_kind: "field",
        course_name: "X",
        holes: 9,
        par: 36,
        scores: [{ user_id: "11111111-1111-4111-8111-111111111111", gross: 50 }],
        idempotency_key: "33333333-3333-4333-8333-333333333333",
      }),
    ).rejects.toMatchObject({ name: "VALIDATION_FAILED" });
  });

  it("submitJokguMatch: 권한 오류는 FORBIDDEN, 연결 오류는 NETWORK로 구분한다", async () => {
    const payload = {
      club_id: "11111111-1111-4111-8111-111111111111",
      side1: ["11111111-1111-4111-8111-111111111111"],
      side2: ["22222222-2222-4222-8222-222222222222"],
      sets: [{ s1: 15, s2: 3 }],
      idempotency_key: "33333333-3333-4333-8333-333333333333",
    };
    __setSupabaseForTest({
      rpc: async () => ({ data: null, error: { message: "FORBIDDEN" } }),
    } as never);
    await expect(submitJokguMatch(payload)).rejects.toMatchObject({ name: "FORBIDDEN" });
    __setSupabaseForTest({
      rpc: async () => ({ data: null, error: { message: "TypeError: Failed to fetch" } }),
    } as never);
    await expect(submitJokguMatch(payload)).rejects.toMatchObject({ name: "NETWORK" });
  });

  it("getJokguClubRules: 클럽 설정을 세트 규칙으로 바꾼다", async () => {
    const chain: Record<string, unknown> = {
      select: () => chain,
      eq: () => chain,
      single: async () => ({
        data: {
          jokgu_players: 3,
          jokgu_sets_to_win: 3,
          jokgu_points_per_set: 21,
          jokgu_deuce_cap: null,
        },
        error: null,
      }),
    };
    const from = jest.fn(() => chain);
    __setSupabaseForTest({ from } as never);
    await expect(getJokguClubRules("11111111-1111-4111-8111-111111111111")).resolves.toEqual({
      rules: { pointsPerSet: 21, setsToWin: 3, deuceCap: null },
      playersPerSide: 3,
    });
    expect(from).toHaveBeenCalledWith("club_settings");
  });

  it("findJokguTeamSheet: 일정이 없으면 오늘 범위로 찾고 팀별로 묶는다", async () => {
    const calls: [string, ...unknown[]][] = [];
    const chain: Record<string, unknown> = {};
    for (const m of ["select", "eq", "gte", "lt", "order", "limit"]) {
      chain[m] = (...args: unknown[]) => {
        calls.push([m, ...args]);
        return chain;
      };
    }
    chain.maybeSingle = async () => ({
      data: {
        id: "44444444-4444-4444-8444-444444444444",
        event_id: "55555555-5555-4555-8555-555555555555",
        team_count: 2,
        events: { title: "목요 정기전", starts_at: "2099-12-18T02:00:00Z" },
        team_slots: [
          { user_id: "11111111-1111-4111-8111-111111111111", team_no: 1 },
          { user_id: "22222222-2222-4222-8222-222222222222", team_no: 2 },
          { user_id: "33333333-3333-4333-8333-333333333333", team_no: 1 },
        ],
      },
      error: null,
    });
    __setSupabaseForTest({ from: () => chain } as never);
    const sheet = await findJokguTeamSheet({
      clubId: "66666666-6666-4666-8666-666666666666",
      from: "2099-12-17T15:00:00.000Z",
      to: "2099-12-18T15:00:00.000Z",
    });
    expect(sheet).toEqual({
      id: "44444444-4444-4444-8444-444444444444",
      eventId: "55555555-5555-4555-8555-555555555555",
      eventTitle: "목요 정기전",
      teamCount: 2,
      teams: {
        1: ["11111111-1111-4111-8111-111111111111", "33333333-3333-4333-8333-333333333333"],
        2: ["22222222-2222-4222-8222-222222222222"],
      },
    });
    expect(calls).toContainEqual(["gte", "events.starts_at", "2099-12-17T15:00:00.000Z"]);
    expect(calls).toContainEqual(["eq", "kind", "jokgu_teams"]);
  });

  it("listEloRatings: 회원별 실력 점수 맵 (numeric 문자열도 숫자로)", async () => {
    const result = {
      data: [{ user_id: "11111111-1111-4111-8111-111111111111", value: "1604.5" }],
      error: null,
    };
    let eqCalls = 0;
    const chain: Record<string, unknown> = {
      select: () => chain,
      eq: () => (++eqCalls === 2 ? Promise.resolve(result) : chain),
    };
    __setSupabaseForTest({ from: () => chain } as never);
    await expect(listEloRatings("66666666-6666-4666-8666-666666666666")).resolves.toEqual({
      "11111111-1111-4111-8111-111111111111": 1604.5,
    });
  });

  it("getCourseHolePars: RPC·이름 스키마가 깨져도 빈 값으로 넘어간다", async () => {
    const chain: Record<string, unknown> = {
      select: () => chain,
      in: async () => ({
        data: [{ id: "not-a-uuid", name: 1 }],
        error: null,
      }),
    };
    __setSupabaseForTest({
      rpc: async () => ({ data: [{ course_id: "bad" }], error: null }),
      from: () => chain,
    } as never);
    await expect(
      getCourseHolePars(
        "3e4fe0c3-9488-46dd-bed9-6d2ac6ffa3bb",
        "6a6532e6-718c-4bf3-8eac-02916dfad799",
        "c1111111-1111-4111-8111-111111111111",
      ),
    ).resolves.toEqual({ front: null, back: null, frontName: null, backName: null });
  });

  it("getCourseHolePars: get_course_holes RPC와 코스 이름을 합친다", async () => {
    const FRONT = "3e4fe0c3-9488-46dd-bed9-6d2ac6ffa3bb";
    const BACK = "6a6532e6-718c-4bf3-8eac-02916dfad799";
    const CLUB = "c1111111-1111-4111-8111-111111111111";
    const frontPars = [4, 4, 3, 5, 4, 4, 3, 4, 5];
    const backPars = [4, 5, 3, 4, 4, 4, 3, 5, 4];
    const rpc = jest.fn(async (_name: string, args: { p_course_id: string }) => ({
      data: [
        {
          course_id: args.p_course_id,
          holes: 9,
          par: 36,
          hole_pars: args.p_course_id === FRONT ? frontPars : backPars,
          hole_handicaps: null,
          source: "master_verified",
          verified: true,
          hole_source: "kga",
          hole_confidence: "official",
        },
      ],
      error: null,
    }));
    const chain: Record<string, unknown> = {
      select: () => chain,
      in: async () => ({
        data: [
          { id: FRONT, name: "레이크" },
          { id: BACK, name: "캐슬" },
        ],
        error: null,
      }),
    };
    __setSupabaseForTest({ rpc, from: () => chain } as never);
    await expect(getCourseHolePars(FRONT, BACK, CLUB)).resolves.toEqual({
      front: frontPars,
      back: backPars,
      frontName: "레이크",
      backName: "캐슬",
    });
    expect(rpc).toHaveBeenCalledWith("get_course_holes", {
      p_course_id: FRONT,
      p_club_id: CLUB,
    });
  });

  it("getCourseHoles: p_club_id를 보내고 club_override 저장값을 읽는다 (CLU-207)", async () => {
    const FRONT = "3e4fe0c3-9488-46dd-bed9-6d2ac6ffa3bb";
    const CLUB = "c1111111-1111-4111-8111-111111111111";
    const overridePars = [3, 4, 5, 4, 3, 4, 5, 4, 4];
    const rpc = jest.fn(async () => ({
      data: [
        {
          course_id: FRONT,
          holes: 9,
          par: 36,
          hole_pars: overridePars,
          hole_handicaps: null,
          source: "club_override",
          verified: false,
          hole_source: null,
          hole_confidence: null,
        },
      ],
      error: null,
    }));
    __setSupabaseForTest({ rpc } as never);
    await expect(getCourseHoles(FRONT, CLUB)).resolves.toMatchObject({
      source: "club_override",
      hole_pars: overridePars,
    });
    expect(rpc).toHaveBeenCalledWith("get_course_holes", {
      p_course_id: FRONT,
      p_club_id: CLUB,
    });
  });

  it("setGolfRoundCourses: set_golf_round_courses RPC를 호출한다 (CLU-207)", async () => {
    const MATCH = "11111111-1111-4111-8111-111111111111";
    const rpc = jest.fn(async () => ({ data: MATCH, error: null }));
    __setSupabaseForTest({ rpc } as never);
    await expect(
      setGolfRoundCourses({
        matchId: MATCH,
        venueId: "v1111111-1111-4111-8111-111111111111",
        frontCourseId: "3e4fe0c3-9488-46dd-bed9-6d2ac6ffa3bb",
        backCourseId: null,
      }),
    ).resolves.toBe(MATCH);
    expect(rpc).toHaveBeenCalledWith("set_golf_round_courses", {
      p_match_id: MATCH,
      p_venue_id: "v1111111-1111-4111-8111-111111111111",
      p_front_course_id: "3e4fe0c3-9488-46dd-bed9-6d2ac6ffa3bb",
      p_back_course_id: null,
    });
  });
});
