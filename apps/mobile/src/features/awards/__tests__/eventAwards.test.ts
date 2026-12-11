import { __setSupabaseForTest } from "../../../lib/supabase/client";
import { listEventAwards } from "../api";

const CLUB = "c1111111-1111-4111-8111-111111111111";
const EVENT = "e1111111-1111-4111-8111-111111111111";
const OTHER = "e2222222-2222-4222-8222-222222222222";
const T1 = "a1111111-1111-4111-8111-111111111111";
const T2 = "a2222222-2222-4222-8222-222222222222";
const U = "b1111111-1111-4111-8111-111111111111";

function grant(id: string, type: string, name: string, event: string) {
  return {
    id,
    award_type_id: type,
    award_name: name,
    event_id: event,
    user_id: U,
    user_name: "박정훈",
    granted_at: "2026-11-16T10:00:00Z",
    basis: {},
  };
}

function type(id: string, name: string, priority: number, prize: string | null) {
  return {
    id,
    club_id: CLUB,
    name,
    method: "rank",
    criteria: {},
    prize,
    currency: "KRW",
    priority,
    dedupe: {},
    active: true,
  };
}

describe("listEventAwards (SCR-211 회원은 확정 결과만)", () => {
  afterEach(() => __setSupabaseForTest(null));

  it("그 대회의 확정 시상만 우선순위 순으로, 상품을 붙여 돌려준다", async () => {
    __setSupabaseForTest({
      rpc: async () => ({
        data: [
          grant("d1111111-1111-4111-8111-111111111111", T2, "롱기스트", EVENT),
          grant("d2222222-2222-4222-8222-222222222222", T1, "메달리스트", OTHER),
          grant("d3333333-3333-4333-8333-333333333333", T1, "메달리스트", EVENT),
        ],
        error: null,
      }),
      from: () => ({
        select: () => ({
          eq: () => ({
            order: () => ({
              order: async () => ({
                data: [type(T1, "메달리스트", 10, "트로피"), type(T2, "롱기스트", 30, null)],
                error: null,
              }),
            }),
          }),
        }),
      }),
    } as never);

    await expect(listEventAwards(CLUB, EVENT)).resolves.toEqual([
      {
        award_type_id: T1,
        award_name: "메달리스트",
        user_id: U,
        user_name: "박정훈",
        prize: "트로피",
      },
      { award_type_id: T2, award_name: "롱기스트", user_id: U, user_name: "박정훈", prize: null },
    ]);
  });
});
