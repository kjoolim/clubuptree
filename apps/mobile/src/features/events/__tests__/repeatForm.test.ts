import type { UpsertEventInput } from "../api";
import {
  buildSeriesInput,
  effectiveMonthlyMode,
  emptyRepeat,
  monthlyModes,
  repeatEnd,
  repeatPreview,
  repeatRule,
  ruleParts,
  toggleDay,
  validateRepeat,
  withFreq,
  type RepeatForm,
} from "../repeatForm";
import {
  dateWithYear,
  lastDateLabel,
  monthlyModeLabel,
  previewDateLabels,
  ruleLabel,
} from "../repeatView";

const CLUB = "c1111111-1111-4111-8111-111111111111";
const MEMBER = "b2222222-2222-4222-8222-222222222222";
// 목업 EventRepeat: 2027년 1월 17일(일) 07:30, 매월 셋째 일요일, 1년
const START = "2027-01-17";
const monthly: RepeatForm = withFreq(emptyRepeat, "monthly", START);

describe("repeatForm (T-020c, FR-A31)", () => {
  it("반복을 고르면 시작 요일·셋째 일요일·끝 1년이 기본", () => {
    expect(monthly).toEqual({
      freq: "monthly",
      byDay: [0],
      monthly: "nthWeekday",
      end: "year",
      untilDate: "",
    });
    expect(withFreq(emptyRepeat, "weekly", "2027-01-06").byDay).toEqual([3]);
    expect(withFreq({ ...emptyRepeat, byDay: [2, 4] }, "biweekly", START).byDay).toEqual([2, 4]);
  });

  it("매월 선택지: 29일 이후는 N번째 요일이 없고, 말일이면 말일이 있다", () => {
    expect(monthlyModes(START)).toEqual(["nthWeekday", "monthDay", "lastWeekday"]);
    expect(monthlyModes("2027-01-30")).toEqual(["monthDay", "lastWeekday"]);
    expect(monthlyModes("2027-02-28")).toEqual([
      "nthWeekday",
      "monthDay",
      "lastWeekday",
      "lastDay",
    ]);
    expect(monthlyModes("2027-01-31")).toEqual(["monthDay", "lastWeekday", "lastDay"]);
    expect(effectiveMonthlyMode(monthly, "2027-01-30")).toBe("monthDay");
    expect(withFreq(monthly, "monthly", "2027-01-31").monthly).toBe("monthDay");
  });

  it("폼 → core 규칙", () => {
    expect(repeatRule(emptyRepeat, START)).toBeNull();
    expect(repeatRule(monthly, START)).toEqual({
      freq: "monthly",
      byWeekday: { nth: 3, weekday: 0 },
    });
    expect(repeatRule({ ...monthly, monthly: "monthDay" }, START)).toEqual({
      freq: "monthly",
      byMonthDay: 17,
    });
    expect(repeatRule({ ...monthly, monthly: "lastWeekday" }, START)).toEqual({
      freq: "monthly",
      byWeekday: { nth: -1, weekday: 0 },
    });
    expect(repeatRule({ ...monthly, monthly: "lastDay" }, "2027-01-31")).toEqual({
      freq: "monthly",
      byMonthDay: -1,
    });
    const tt = toggleDay(toggleDay(withFreq(emptyRepeat, "biweekly", "2027-01-05"), 4), 2);
    expect(repeatRule(tt, "2027-01-05")).toEqual({ freq: "weekly", interval: 2, byDay: [4] });
    expect(repeatRule({ ...emptyRepeat, freq: "weekly" }, "2027-01-05")).toEqual({
      freq: "weekly",
      interval: 1,
      byDay: [2],
    });
  });

  it("끝 조건: 1년 = 12번째 달 말일, 올해 12월, 날짜, 계속", () => {
    expect(repeatEnd(monthly, START)).toEqual({ untilDate: "2027-12-31" });
    expect(repeatEnd({ ...monthly, end: "yearEnd" }, "2027-03-01")).toEqual({
      untilDate: "2027-12-31",
    });
    expect(repeatEnd({ ...monthly, end: "until", untilDate: "2027-06-30" }, START)).toEqual({
      untilDate: "2027-06-30",
    });
    expect(repeatEnd({ ...monthly, end: "until" }, START)).toEqual({ untilDate: null });
    expect(repeatEnd({ ...monthly, end: "forever" }, START)).toEqual({ untilDate: null });
  });

  it("미리보기: 목업처럼 앞 3개와 외 9개 · 12월 19일까지", () => {
    expect(repeatPreview(monthly, START, "07:30")).toEqual({
      first: ["2027-01-17T07:30", "2027-02-21T07:30", "2027-03-21T07:30"],
      total: 12,
      last: "2027-12-19T07:30",
    });
    expect(repeatPreview({ ...monthly, end: "forever" }, START, "07:30")).toEqual({
      first: ["2027-01-17T07:30", "2027-02-21T07:30", "2027-03-21T07:30"],
      total: null,
      last: null,
    });
    expect(repeatPreview(emptyRepeat, START, "07:30")).toBeNull();
    expect(repeatPreview({ ...monthly, end: "until" }, START, "07:30")).toBeNull();
    expect(repeatPreview(monthly, START, "7:30")).toBeNull();
  });

  it("검사: 요일 없음·끝 날짜·만들 회차 없음", () => {
    expect(validateRepeat(emptyRepeat, START, "07:30")).toBeNull();
    expect(validateRepeat(monthly, START, "07:30")).toBeNull();
    expect(validateRepeat({ ...emptyRepeat, freq: "weekly" }, START, "07:30")).toBe("repeatDays");
    for (const untilDate of ["", "2027-01-16", "2029-01-18"]) {
      expect(validateRepeat({ ...monthly, end: "until", untilDate }, START, "07:30")).toBe(
        "repeatUntil",
      );
    }
    expect(
      validateRepeat(
        { ...monthly, monthly: "monthDay", end: "until", untilDate: "2027-02-10" },
        "2027-01-31",
        "07:30",
      ),
    ).toBeNull();
    expect(
      validateRepeat(
        { ...monthly, monthly: "monthDay", end: "until", untilDate: "2027-02-10" },
        "2027-01-30",
        "07:30",
      ),
    ).toBeNull();
    expect(
      validateRepeat(
        { ...withFreq(emptyRepeat, "weekly", "2027-01-04"), end: "until", untilDate: "2027-01-04" },
        "2027-01-05",
        "07:30",
      ),
    ).toBe("repeatUntil");
    expect(
      validateRepeat(
        { ...withFreq(emptyRepeat, "weekly", "2027-01-04"), end: "until", untilDate: "2027-01-06" },
        "2027-01-05",
        "07:30",
      ),
    ).toBe("repeatEmpty");
  });

  it("create_series 입력: 틀은 첫 회 기준 분 단위 상대 시간", () => {
    const event: UpsertEventInput = {
      club_id: CLUB,
      kind: "tournament",
      title: "굿샷 월례회",
      starts_at: "2027-01-16T22:30:00.000Z",
      ends_at: "2027-01-17T03:30:00.000Z",
      rsvp_deadline: "2027-01-16T09:00:00.000Z",
      place_id: null,
      place_name: "솔빛CC",
      place_url: "",
      capacity: 24,
      round_kind: "field",
      course_name: "OUT",
      tee_time: "2027-01-16T22:42:00.000Z",
      facilitator_ids: [MEMBER],
    };
    expect(buildSeriesInput(event, monthly, { startDate: START, startTime: "07:30" })).toEqual({
      club_id: CLUB,
      rrule: "FREQ=MONTHLY;BYDAY=3SU",
      dtstart_local: "2027-01-17T07:30:00",
      until_date: "2027-12-31",
      max_count: null,
      template: {
        title: "굿샷 월례회",
        kind: "tournament",
        duration_min: 300,
        place_id: null,
        place_name: "솔빛CC",
        place_url: null,
        capacity: 24,
        rsvp_deadline_offset_min: 810,
        round_kind: "field",
        course_name: "OUT",
        tee_offset_min: 12,
        facilitator_ids: [MEMBER],
      },
    });
    const bare = buildSeriesInput(
      { club_id: CLUB, title: "정모", starts_at: "2027-01-16T22:30:00.000Z" },
      { ...withFreq(emptyRepeat, "weekly", START), end: "forever" },
      { startDate: START, startTime: "07:30" },
    );
    expect(bare).toMatchObject({
      rrule: "FREQ=WEEKLY;INTERVAL=1;BYDAY=SU",
      until_date: null,
      template: {
        kind: "regular",
        duration_min: null,
        rsvp_deadline_offset_min: null,
        tee_offset_min: null,
        place_id: null,
        capacity: null,
        facilitator_ids: [],
      },
    });
    expect(() =>
      buildSeriesInput(event, emptyRepeat, { startDate: START, startTime: "07:30" }),
    ).toThrow();
  });

  it("저장된 규칙 → 문구 조각", () => {
    expect(ruleParts("FREQ=WEEKLY;INTERVAL=2;BYDAY=TU,TH")).toEqual({
      kind: "weekly",
      interval: 2,
      days: [2, 4],
    });
    expect(ruleParts("FREQ=MONTHLY;BYDAY=3SU")).toEqual({ kind: "nthWeekday", nth: 3, weekday: 0 });
    expect(ruleParts("FREQ=MONTHLY;BYDAY=-1SA")).toEqual({ kind: "lastWeekday", weekday: 6 });
    expect(ruleParts("FREQ=MONTHLY;BYMONTHDAY=17")).toEqual({ kind: "monthDay", day: 17 });
    expect(ruleParts("FREQ=MONTHLY;BYMONTHDAY=-1")).toEqual({ kind: "lastDay" });
    expect(ruleParts("FREQ=DAILY")).toBeNull();
  });
});

describe("repeatView 문구", () => {
  const t = (key: string, opts?: Record<string, unknown>) =>
    opts ? `${key}${JSON.stringify(opts)}` : key;

  it("매월 선택지 문구", () => {
    expect(monthlyModeLabel("nthWeekday", START, t)).toBe(
      'events.repeat.monthly.nthWeekday{"nth":"events.repeat.nth3","weekday":"events.repeat.wdl0"}',
    );
    expect(monthlyModeLabel("monthDay", START, t)).toBe('events.repeat.monthly.monthDay{"day":17}');
    expect(monthlyModeLabel("lastWeekday", START, t)).toBe(
      'events.repeat.monthly.lastWeekday{"weekday":"events.repeat.wdl0"}',
    );
    expect(monthlyModeLabel("lastDay", START, t)).toBe("events.repeat.monthly.lastDay");
  });

  it("규칙 문구", () => {
    expect(ruleLabel({ kind: "weekly", interval: 1, days: [2, 4] }, t)).toBe(
      'events.repeat.rule.weekly{"days":"events.repeat.wd2events.repeat.daysJoinevents.repeat.wd4"}',
    );
    expect(ruleLabel({ kind: "weekly", interval: 2, days: [6] }, t)).toBe(
      'events.repeat.rule.biweekly{"days":"events.repeat.wd6"}',
    );
    expect(ruleLabel({ kind: "nthWeekday", nth: 3, weekday: 0 }, t)).toBe(
      'events.repeat.rule.nthWeekday{"nth":"events.repeat.nth3","weekday":"events.repeat.wdl0"}',
    );
    expect(ruleLabel({ kind: "lastWeekday", weekday: 6 }, t)).toBe(
      'events.repeat.rule.lastWeekday{"weekday":"events.repeat.wdl6"}',
    );
    expect(ruleLabel({ kind: "monthDay", day: 5 }, t)).toBe('events.repeat.rule.monthDay{"day":5}');
    expect(ruleLabel({ kind: "lastDay" }, t)).toBe("events.repeat.rule.lastDay");
  });

  it("미리보기 날짜는 첫 줄과 해가 바뀌는 줄에만 연도", () => {
    const ko = (key: string, o?: Record<string, unknown>) =>
      key === "events.repeat.dateWithYear" ? `${String(o?.year)}년 ${String(o?.date)}` : key;
    expect(previewDateLabels(["2027-11-21", "2027-12-19", "2028-01-16"], "ko", ko)).toEqual([
      "2027년 11월 21일 (일)",
      "12월 19일 (일)",
      "2028년 1월 16일 (일)",
    ]);
    expect(dateWithYear("2027-12-19", "ko", ko)).toBe("2027년 12월 19일 (일)");
  });

  it("미리보기 마지막 날은 요일 없이 연·월·일", () => {
    const t = (key: string, o?: Record<string, unknown>) =>
      `${key}:${String(o?.year)}-${String(o?.month)}-${String(o?.day)}`;
    expect(lastDateLabel("2027-02-07", t)).toBe("events.repeat.lastDate:2027-2-7");
  });
});
