import type { ClubTerm, ClubTitle } from "../termsApi";
import {
  initialTerm,
  moveTitle,
  officersValid,
  presidentIsOwner,
  shortDate,
  termPeriod,
} from "../termView";

const t = (key: string, o?: Record<string, unknown>) => `${key}:${JSON.stringify(o ?? {})}`;

function term(id: string, status: ClubTerm["status"]): ClubTerm {
  return { id, name: id, starts_on: "2026-01-01", ends_on: null, status };
}

const TITLES: ClubTitle[] = [
  { id: "own", name: "회장", role: "owner", is_owner: true, sort_order: 0, archived_at: null },
  { id: "tr", name: "총무", role: "admin", is_owner: false, sort_order: 1, archived_at: null },
];

describe("termView (T-120)", () => {
  it("날짜를 짧게 쓴다", () => {
    expect(shortDate("2026-01-09")).toBe("2026.1.9");
  });

  it("종료일이 없으면 시작일만 쓴다", () => {
    expect(termPeriod({ starts_on: "2026-01-01", ends_on: null }, t)).toBe(
      'terms.periodOpen:{"from":"2026.1.1"}',
    );
    expect(termPeriod({ starts_on: "2025-01-01", ends_on: "2025-12-31" }, t)).toBe(
      'terms.period:{"from":"2025.1.1","to":"2025.12.31"}',
    );
  });

  it("처음엔 지금 임기, 없으면 다음 임기, 없으면 최근 임기를 고른다", () => {
    expect(initialTerm([term("p", "closed"), term("a", "active")])?.id).toBe("a");
    expect(initialTerm([term("p", "closed"), term("n", "planned")])?.id).toBe("n");
    expect(initialTerm([term("p", "closed")])?.id).toBe("p");
    expect(initialTerm([])).toBeNull();
  });

  it("직책을 한 칸 옮기고 끝에서는 옮기지 않는다", () => {
    expect(moveTitle(["a", "b", "c"], "b", -1)).toEqual(["b", "a", "c"]);
    expect(moveTitle(["a", "b", "c"], "b", 1)).toEqual(["a", "c", "b"]);
    expect(moveTitle(["a", "b"], "a", -1)).toBeNull();
    expect(moveTitle(["a", "b"], "b", 1)).toBeNull();
    expect(moveTitle(["a"], "x", 1)).toBeNull();
  });

  it("지금 임기는 회장 1명, 다음 임기는 0~1명", () => {
    const owner = { user_id: "u1", title_id: "own" };
    const second = { user_id: "u2", title_id: "own" };
    const tr = { user_id: "u3", title_id: "tr" };
    expect(officersValid([owner, tr], TITLES, "active")).toBe(true);
    expect(officersValid([tr], TITLES, "active")).toBe(false);
    expect(officersValid([tr], TITLES, "planned")).toBe(true);
    expect(officersValid([owner, second], TITLES, "planned")).toBe(false);
  });

  it("지금 임기 회장은 클럽 회장만, 다음 임기 회장은 누구나 적어 둔다", () => {
    const owner = { user_id: "u1", title_id: "own" };
    const other = { user_id: "u2", title_id: "own" };
    expect(presidentIsOwner([owner], TITLES, "active", ["u1"])).toBe(true);
    expect(presidentIsOwner([other], TITLES, "active", ["u1"])).toBe(false);
    expect(presidentIsOwner([other], TITLES, "planned", ["u1"])).toBe(true);
  });
});
