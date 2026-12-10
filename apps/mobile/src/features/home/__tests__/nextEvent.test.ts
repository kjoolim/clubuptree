import { optimisticRsvp } from "../../events/eventDetailView";
import { nextEventLabel, nextEventWhen, pickNextEvent } from "../nextEvent";

const NOW = Date.parse("2026-12-11T00:00:00Z");

describe("SCR-101 다음 일정 표시 규칙 (T-021b)", () => {
  it("끝나지 않은 가장 이른 일정을 고른다 (진행 중 포함)", () => {
    const rows = [
      { id: "later", starts_at: "2026-12-19T06:00:00Z", ends_at: null },
      { id: "past", starts_at: "2026-12-10T06:00:00Z", ends_at: "2026-12-10T09:00:00Z" },
      { id: "ongoing", starts_at: "2026-12-10T23:00:00Z", ends_at: "2026-12-11T02:00:00Z" },
      { id: "soon", starts_at: "2026-12-12T06:00:00Z" },
    ];
    expect(pickNextEvent(rows, NOW)?.id).toBe("ongoing");
    expect(pickNextEvent(rows.slice(0, 2), NOW)?.id).toBe("later");
    expect(pickNextEvent([rows[1]!], NOW)).toBeNull();
  });

  it("끝 시각이 없으면 시작 시각이 지나면 다음 일정이 아니다", () => {
    expect(pickNextEvent([{ starts_at: "2026-12-10T23:59:00Z" }], NOW)).toBeNull();
  });

  it('마감까지 남은 날·시간, 마감 없음, 마감 지남 (목업 "다음 일정 · 마감까지 1일")', () => {
    expect(nextEventLabel("2026-12-12T09:00:00Z", NOW)).toEqual({
      key: "home.nextEvent.labelDays",
      params: { count: 1 },
    });
    expect(nextEventLabel("2026-12-11T05:30:00Z", NOW)).toEqual({
      key: "home.nextEvent.labelHours",
      params: { count: 6 },
    });
    expect(nextEventLabel("2026-12-11T00:10:00Z", NOW)).toEqual({
      key: "home.nextEvent.labelHours",
      params: { count: 1 },
    });
    expect(nextEventLabel(null, NOW)).toEqual({ key: "home.nextEvent.label" });
    expect(nextEventLabel("2026-12-10T09:00:00Z", NOW)).toEqual({
      key: "home.nextEvent.labelClosed",
    });
  });

  it('시작 시각과 장소 한 줄 (목업 "12월 12일 (토) 오후 3:00 · 족구장 A")', () => {
    expect(nextEventWhen("2026-12-12T06:00:00Z", "족구장 A", "Asia/Seoul", "ko")).toBe(
      "12월 12일 (토) 오후 3:00 · 족구장 A",
    );
    expect(nextEventWhen("2026-12-12T06:00:00Z", null, "Asia/Seoul", "ko")).toBe(
      "12월 12일 (토) 오후 3:00",
    );
  });

  it("응답 직후 참석 수: 참석이면 +1, 참석에서 바꾸면 -1, 그대로면 유지", () => {
    const base = { my_rsvp: null, going_count: 12 };
    expect(optimisticRsvp(base, "going").going_count).toBe(13);
    expect(optimisticRsvp(base, "maybe").going_count).toBe(12);
    const going = { my_rsvp: { status: "going" as const }, going_count: 12 };
    expect(optimisticRsvp(going, "going").going_count).toBe(12);
    expect(optimisticRsvp(going, "not_going")).toEqual({
      my_rsvp: { status: "not_going", waitlist_pos: null },
      going_count: 11,
    });
    expect(
      optimisticRsvp({ my_rsvp: { status: "going" as const }, going_count: 0 }, "maybe")
        .going_count,
    ).toBe(0);
  });
});
