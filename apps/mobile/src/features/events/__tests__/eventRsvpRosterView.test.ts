import type { EventRsvpRosterMember } from "../rsvpApi";
import {
  countRsvpRoster,
  filterRsvpRoster,
  groupRsvpRoster,
  mealCheckRows,
  rsvpRosterTotal,
} from "../eventRsvpRosterView";

const member = (
  over: Partial<EventRsvpRosterMember> & Pick<EventRsvpRosterMember, "user_id" | "name">,
): EventRsvpRosterMember => ({
  is_placeholder: false,
  status: null,
  waitlist_pos: null,
  set_by_admin: false,
  ...over,
});

const roster: EventRsvpRosterMember[] = [
  member({ user_id: "a0000000-0000-4000-8000-000000000001", name: "김운영", status: "going" }),
  member({ user_id: "a0000000-0000-4000-8000-000000000002", name: "박총무", status: "waitlist" }),
  member({ user_id: "a0000000-0000-4000-8000-000000000003", name: "이경기", status: "maybe" }),
  member({ user_id: "a0000000-0000-4000-8000-000000000004", name: "최민수", status: "not_going" }),
  member({ user_id: "a0000000-0000-4000-8000-000000000015", name: "권명부", is_placeholder: true }),
  member({ user_id: "a0000000-0000-4000-8000-000000000016", name: "황명부", is_placeholder: true }),
];

describe("eventRsvpRosterView (CLU-210)", () => {
  it("다섯 상태 합이 전체 인원과 같다", () => {
    const counts = countRsvpRoster(roster);
    expect(counts).toEqual({ going: 1, waitlist: 1, maybe: 1, not_going: 1, none: 2 });
    expect(rsvpRosterTotal(counts)).toBe(roster.length);
  });

  it("검색·필터는 이름과 상태를 같이 본다", () => {
    expect(filterRsvpRoster(roster, "명부", "all").map((m) => m.name)).toEqual([
      "권명부",
      "황명부",
    ]);
    expect(filterRsvpRoster(roster, "", "none")).toHaveLength(2);
    expect(filterRsvpRoster(roster, "권", "none")).toHaveLength(1);
  });

  it("상태별로 묶으면 합이 전체와 같다", () => {
    const grouped = groupRsvpRoster(roster);
    const n =
      grouped.going.length +
      grouped.waitlist.length +
      grouped.maybe.length +
      grouped.not_going.length +
      grouped.none.length;
    expect(n).toBe(roster.length);
  });

  it("식사 줄은 참석 전원과 미응답 명부를 나눈다", () => {
    const going = [{ user_id: roster[0]!.user_id, name: roster[0]!.name, is_placeholder: false }];
    const rows = mealCheckRows(going, roster);
    expect(rows.going).toHaveLength(1);
    expect(rows.unanswered.map((m) => m.name)).toEqual(["권명부", "황명부"]);
  });
});
