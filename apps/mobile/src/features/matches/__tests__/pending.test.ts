import { countMyPendingConfirmations } from "../api";
import { needsMyConfirmation } from "../pending";
import { __setSupabaseForTest } from "../../../lib/supabase/client";

const ME = "a1111111-1111-4111-8111-111111111111";
const OTHER = "b2222222-2222-4222-8222-222222222222";
const MATE = "c3333333-3333-4333-8333-333333333333";
const CLUB = "d4444444-4444-4444-8444-444444444444";

describe("확인 요청 대상 (SCR-201, 하단 기록 탭 배지)", () => {
  const base = { status: "pending", enteredBy: OTHER, mySide: 2, enteredSide: 1, userId: ME };

  it("상대편이 입력한 확인 대기 경기는 내가 확인한다", () => {
    expect(needsMyConfirmation(base)).toBe(true);
    expect(needsMyConfirmation({ ...base, enteredSide: null })).toBe(true);
  });

  it("확정됐거나, 내가 입력했거나, 같은 편이 입력했거나, 참가하지 않았으면 아니다", () => {
    expect(needsMyConfirmation({ ...base, status: "confirmed" })).toBe(false);
    expect(needsMyConfirmation({ ...base, enteredBy: ME })).toBe(false);
    expect(needsMyConfirmation({ ...base, enteredSide: 2 })).toBe(false);
    expect(needsMyConfirmation({ ...base, mySide: null })).toBe(false);
  });

  it("골프는 동반자 모두 side=1이어도 입력자가 아니면 확인한다 (FLOW-05)", () => {
    expect(
      needsMyConfirmation({
        status: "pending",
        enteredBy: OTHER,
        mySide: 1,
        enteredSide: 1,
        userId: ME,
        sport: "golf",
      }),
    ).toBe(true);
    expect(
      needsMyConfirmation({
        status: "pending",
        enteredBy: ME,
        mySide: 1,
        enteredSide: 1,
        userId: ME,
        sport: "golf",
      }),
    ).toBe(false);
  });

  afterEach(() => __setSupabaseForTest(null));

  it("클럽의 확인 대기 경기를 한 번에 불러와 내가 확인할 것만 센다", async () => {
    const calls: unknown[][] = [];
    const query = {
      select: (...a: unknown[]) => (calls.push(["select", ...a]), query),
      eq: (...a: unknown[]) => (calls.push(["eq", ...a]), query),
      then: (resolve: (v: unknown) => void) =>
        resolve({
          data: [
            {
              status: "pending",
              entered_by: OTHER,
              sport: "jokgu",
              match_participants: [
                { user_id: OTHER, side: 1 },
                { user_id: ME, side: 2 },
              ],
            },
            {
              status: "pending",
              entered_by: MATE,
              sport: "jokgu",
              match_participants: [
                { user_id: MATE, side: 2 },
                { user_id: ME, side: 2 },
              ],
            },
            {
              status: "pending",
              entered_by: OTHER,
              sport: "jokgu",
              match_participants: [{ user_id: OTHER, side: 1 }],
            },
            {
              status: "pending",
              entered_by: OTHER,
              sport: "golf",
              match_participants: [
                { user_id: OTHER, side: 1 },
                { user_id: ME, side: 1 },
              ],
            },
          ],
          error: null,
        }),
    };
    __setSupabaseForTest({ from: () => query } as never);
    // 족구 상대편 1 + 골프 동반자 1
    await expect(countMyPendingConfirmations(CLUB, ME)).resolves.toBe(2);
    expect(calls).toEqual([
      ["select", "status,entered_by,sport,match_participants(user_id,side)"],
      ["eq", "club_id", CLUB],
      ["eq", "status", "pending"],
    ]);
  });
});
