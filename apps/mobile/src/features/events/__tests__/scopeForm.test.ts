import type { ScopeEvent, UpsertEventInput } from "../api";
import { emptyForm, type EventForm } from "../eventForm";
import {
  allowedScopes,
  changeItems,
  isEmptyPatch,
  isFacilitatorsOnlyPatch,
  scopeCounts,
  seriesPatchFrom,
  type EditSnapshot,
} from "../scopeForm";

const CLUB = "c1111111-1111-4111-8111-111111111111";
const SOL = "a1111111-1111-4111-8111-111111111111";
const SKY = "a2222222-2222-4222-8222-222222222222";
const MEMBER = "b2222222-2222-4222-8222-222222222222";

const baseInput: UpsertEventInput = {
  club_id: CLUB,
  title: "굿샷 월례회",
  starts_at: "2027-02-20T22:30:00.000Z",
  ends_at: "2027-02-21T03:30:00.000Z",
  place_id: SOL,
  place_name: "솔빛CC",
  place_url: null,
  capacity: 24,
  rsvp_deadline: "2027-02-20T09:00:00.000Z",
  round_kind: "field",
  course_name: null,
  tee_time: "2027-02-20T22:42:00.000Z",
  facilitator_ids: [MEMBER],
};

const baseForm: EventForm = {
  ...emptyForm(new Date("2027-01-01T00:00:00Z"), "Asia/Seoul"),
  startDate: "2027-02-21",
  startTime: "07:30",
  deadlinePreset: "dayBefore18",
};

function snap(input: Partial<UpsertEventInput> = {}, form: Partial<EventForm> = {}): EditSnapshot {
  return { form: { ...baseForm, ...form }, input: { ...baseInput, ...input } };
}

describe("seriesPatchFrom (FR-A32)", () => {
  it("바뀐 것이 없으면 빈 patch", () => {
    expect(isEmptyPatch(seriesPatchFrom(snap(), snap()))).toBe(true);
  });

  it("장소만 바꾸면 장소 세 칸만 보낸다", () => {
    expect(
      seriesPatchFrom(snap(), snap({ place_id: SKY, place_name: "하늘숲CC", place_url: "" })),
    ).toEqual({ place_id: SKY, place_name: "하늘숲CC", place_url: null });
  });

  it("시각을 옮기면 time만, 끝·티타임 간격이 그대로면 보내지 않는다", () => {
    const after = snap(
      {
        starts_at: "2027-02-20T23:00:00.000Z",
        ends_at: "2027-02-21T04:00:00.000Z",
        tee_time: "2027-02-20T23:12:00.000Z",
      },
      { startTime: "08:00" },
    );
    const patch = seriesPatchFrom(snap(), after);
    // 전날 오후 6시 마감은 시작과의 간격이 30분 늘어난다
    expect(patch).toEqual({ time: "08:00", rsvp_deadline_offset_min: 840 });
    expect(changeItems(snap(), after, patch)).toEqual([
      { kind: "time", from: "07:30", to: "08:00" },
    ]);
  });

  it("날짜·제목·정원·진행·라운드·마감·끝·티오프", () => {
    const after = snap(
      {
        title: "2월 월례회",
        capacity: null,
        ends_at: null,
        rsvp_deadline: null,
        round_kind: "screen",
        course_name: "골프존",
        tee_time: "2027-02-20T22:30:00.000Z",
        facilitator_ids: [],
      },
      { startDate: "2027-02-28", deadlinePreset: "custom" },
    );
    const patch = seriesPatchFrom(snap(), after);
    expect(patch).toEqual({
      title: "2월 월례회",
      date: "2027-02-28",
      duration_min: null,
      capacity: null,
      rsvp_deadline_offset_min: null,
      round_kind: "screen",
      course_name: "골프존",
      tee_offset_min: 0,
      facilitator_ids: [],
    });
    expect(allowedScopes(patch)).toEqual(["this"]);
    expect(changeItems(snap(), after, patch).map((i) => i.kind)).toEqual([
      "title",
      "date",
      "duration",
      "capacity",
      "deadline",
      "round",
      "tee",
      "facilitators",
    ]);
  });

  it("날짜를 안 옮기면 세 범위 모두", () => {
    expect(allowedScopes({ time: "08:00" })).toEqual(["this", "following", "all"]);
  });

  it("진행자만 바뀌면 facilitators-only patch", () => {
    const patch = seriesPatchFrom(snap({ facilitator_ids: [] }), snap({ facilitator_ids: [MEMBER] }));
    expect(patch).toEqual({ facilitator_ids: [MEMBER] });
    expect(isFacilitatorsOnlyPatch(patch)).toBe(true);
    expect(isFacilitatorsOnlyPatch({ time: "08:00", facilitator_ids: [MEMBER] })).toBe(false);
    expect(isFacilitatorsOnlyPatch({})).toBe(false);
  });
});

describe("scopeCounts (SCR-403a)", () => {
  const ev = (i: number, overridden = false, responders: string[] = []): ScopeEvent => ({
    id: `e${i}`,
    startsAt: `2027-0${i}-01T00:00:00Z`,
    seriesIndex: i,
    overridden,
    responders,
  });
  const events = [ev(2, false, ["u1", "u2"]), ev(3, true, ["u3"]), ev(4, false, ["u1"]), ev(5)];

  it("이 일정만", () => {
    expect(scopeCounts(events, "e3", "this")).toEqual({ count: 1, kept: 0, notify: 1 });
  });

  it("이후: 따로 고친 일정은 그대로 두고 알림에서도 뺀다", () => {
    expect(scopeCounts(events, "e2", "following")).toEqual({ count: 3, kept: 1, notify: 2 });
    expect(scopeCounts(events, "e4", "following")).toEqual({ count: 2, kept: 0, notify: 1 });
  });

  it("모든: 앞으로의 회차 전체", () => {
    expect(scopeCounts(events, "e5", "all")).toEqual({ count: 3, kept: 1, notify: 2 });
  });

  it("이후 모두 취소는 따로 고친 일정도 취소한다", () => {
    expect(scopeCounts(events, "e3", "cancelFollowing")).toEqual({ count: 3, kept: 0, notify: 2 });
  });

  it("회차를 못 찾으면 0", () => {
    expect(scopeCounts(events, "zz", "following")).toEqual({ count: 0, kept: 0, notify: 0 });
  });
});
