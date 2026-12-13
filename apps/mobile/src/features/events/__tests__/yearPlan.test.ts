import type { PlanItem, SeriesPlan } from "../planApi";
import {
  carriedPlaces,
  collapseFrom,
  planCardModel,
  planEdits,
  planRows,
  planShareText,
  planSummary,
  planTitle,
  planYearLabel,
  rowTime,
  withRowDraft,
  type PlanDraft,
} from "../yearPlan";

const TZ = "Asia/Seoul";
const NOW = new Date("2029-12-01T00:00:00Z");
const SOL = "11111111-1111-4111-8111-111111111111";
const SKY = "22222222-2222-4222-8222-222222222222";
// 2030년 매월 셋째 일요일
const DAYS = [20, 17, 17, 21, 19, 16, 21, 18, 15, 20, 17, 15];

const t = (key: string, opts?: Record<string, unknown>) =>
  opts && Object.keys(opts).length ? `${key}:${JSON.stringify(opts)}` : key;

function item(i: number, patch: Partial<PlanItem> = {}): PlanItem {
  const mm = String(i).padStart(2, "0");
  const dd = String(DAYS[i - 1]).padStart(2, "0");
  return {
    event_id: `e${String(i).padStart(7, "0")}-0000-4000-8000-000000000000`,
    series_index: i,
    starts_at: `2030-${mm}-${dd}T07:30:00+09:00`,
    place_id: SOL,
    place_name: "솔빛CC",
    place_url: null,
    tee_time: i <= 3 ? `2030-${mm}-${dd}T07:42:00+09:00` : null,
    cancelled: false,
    overridden: [],
    has_records: false,
    ...patch,
  };
}

function plan(items: PlanItem[] = Array.from({ length: 12 }, (_, i) => item(i + 1))): SeriesPlan {
  return {
    series: {
      id: "s0000000-0000-4000-8000-000000000000",
      club_id: "c0000000-0000-4000-8000-000000000000",
      rrule: "FREQ=MONTHLY;BYDAY=3SU",
      dtstart_local: "2030-01-01T07:30:00",
      tz: TZ,
      until_date: "2030-12-31",
      max_count: null,
      title: "굿샷 월례회",
      place_name: "솔빛CC",
      season_label: null,
      ended_at: null,
      next_of: null,
      next_series_id: null,
    },
    items,
  };
}

const id = (i: number) => item(i).event_id;

describe("yearPlan (SCR-439a, FR-A33)", () => {
  it("회차 줄: 날짜·장소·티오프, 지난·기록 있는 회차는 고칠 수 없다", () => {
    const p = plan([item(1, { has_records: true }), item(2), item(3, { cancelled: true })]);
    const rows = planRows(p, {}, NOW, TZ);
    expect(rows.map((r) => [r.date, r.place.name, r.tee, r.editable])).toEqual([
      ["2030-01-20", "솔빛CC", "07:42", false],
      ["2030-02-17", "솔빛CC", "07:42", true],
      ["2030-03-17", "솔빛CC", "07:42", false],
    ]);
    expect(planRows(p, {}, new Date("2030-02-20T00:00:00Z"), TZ)[1]?.editable).toBe(false);
  });

  it("원래 값과 같으면 고친 것으로 치지 않고, 시작을 옮기면 티오프도 같이 옮겨 보여 준다", () => {
    const p = plan();
    let d: PlanDraft = withRowDraft(p, {}, id(2), { date: "2030-02-17", time: "07:30" }, TZ);
    expect(d).toEqual({});
    d = withRowDraft(p, d, id(2), { time: "08:00", tee: "08:12" }, TZ);
    expect(d[id(2)]).toEqual({ time: "08:00" });
    const row = planRows(p, d, NOW, TZ)[1]!;
    expect([row.time, row.tee, row.changed]).toEqual(["08:00", "08:12", true]);
    expect(withRowDraft(p, d, id(2), null, TZ)).toEqual({});
  });

  it("한 번에 저장할 목록: 장소·티오프·날짜·쉬는 달", () => {
    const p = plan();
    let d: PlanDraft = {};
    d = withRowDraft(
      p,
      d,
      id(2),
      { place: { id: SKY, name: "하늘숲CC", url: null }, tee: "08:10" },
      TZ,
    );
    d = withRowDraft(p, d, id(7), { cancel: true }, TZ);
    d = withRowDraft(
      p,
      d,
      id(4),
      { date: "2030-04-28", place: { id: null, name: "임시 스크린", url: null } },
      TZ,
    );
    expect(planEdits(p, d, TZ)).toEqual([
      {
        event_id: id(2),
        place_id: SKY,
        place_name: null,
        place_url: null,
        tee_time: "2030-02-16T23:10:00.000Z",
      },
      {
        event_id: id(4),
        starts_at: "2030-04-27T22:30:00.000Z",
        place_id: null,
        place_name: "임시 스크린",
        place_url: null,
      },
      { event_id: id(7), cancel: true },
    ]);
  });

  it("티오프를 비우면 미정(null)으로 보낸다", () => {
    const p = plan();
    const d = withRowDraft(p, {}, id(1), { tee: null }, TZ);
    expect(planEdits(p, d, TZ)).toEqual([{ event_id: id(1), tee_time: null }]);
    expect(rowTime(planRows(p, d, NOW, TZ)[0]!, true, t)).toBe("events.plan.teeUnknown");
  });

  it("오른쪽 칸: 골프는 티오프, 그 밖은 시작 시각, 쉬는 달은 취소", () => {
    const p = plan();
    const d = withRowDraft(p, {}, id(8), { cancel: true }, TZ);
    const rows = planRows(p, d, NOW, TZ);
    expect(rowTime(rows[0]!, true, t)).toBe("07:42");
    expect(rowTime(rows[4]!, true, t)).toBe("events.plan.teeUnknown");
    expect(rowTime(rows[4]!, false, t)).toBe("07:30");
    expect(rowTime(rows[7]!, true, t)).toBe("events.plan.offShort");
  });

  it("마지막으로 바뀐 회차 뒤 장소가 같은 회차 3개 이상은 접는다 (목업 9~12월 4회)", () => {
    const p = plan();
    let d: PlanDraft = withRowDraft(
      p,
      {},
      id(2),
      { place: { id: SKY, name: "하늘숲CC", url: null } },
      TZ,
    );
    d = withRowDraft(p, d, id(7), { cancel: true }, TZ);
    d = withRowDraft(p, d, id(8), { cancel: true }, TZ);
    expect(collapseFrom(planRows(p, d, NOW, TZ), p.items)).toBe(8);
    expect(collapseFrom(planRows(p, {}, NOW, TZ), p.items)).toBe(3);
    const d10 = withRowDraft(p, {}, id(10), { cancel: true }, TZ);
    expect(collapseFrom(planRows(p, d10, NOW, TZ), p.items)).toBeNull();
    const mixed = plan([
      ...p.items.slice(0, 10),
      item(11, { place_name: "하늘숲CC", place_id: SKY }),
      item(12),
    ]);
    expect(collapseFrom(planRows(mixed, {}, NOW, TZ), mixed.items)).toBeNull();
  });

  it("제목은 시즌 이름, 없으면 해 + 제목. 요약은 규칙·기본 장소·횟수", () => {
    const p = plan();
    expect(planYearLabel(p)).toBe("2030");
    expect(planTitle(p, t)).toBe('events.plan.title:{"label":"2030 굿샷 월례회"}');
    expect(planTitle({ ...p, series: { ...p.series, season_label: "2030 월례회" } }, t)).toBe(
      'events.plan.title:{"label":"2030 월례회"}',
    );
    expect(planSummary(p, t)).toContain('events.plan.basePlace:{"name":"솔빛CC"}');
    expect(planSummary(p, t)).toContain('events.plan.count:{"count":12}');
  });

  it("시리즈가 해를 넘기면 제목 연도는 2026~2027처럼 범위를 쓴다", () => {
    const p = plan();
    p.series.dtstart_local = "2026-12-20T07:30:00";
    p.series.until_date = "2027-11-30";
    expect(planYearLabel(p)).toBe("2026~2027");
    expect(planTitle(p, t)).toBe('events.plan.title:{"label":"2026~2027 굿샷 월례회"}');
    expect(
      planTitle({ ...p, series: { ...p.series, season_label: "2026 월례회" } }, t),
    ).toBe('events.plan.title:{"label":"2026~2027 월례회"}');
  });

  it("다음 해로 가져갈 장소: 따로 바꾼 달만, 쉬는 달은 빼고", () => {
    const p = plan([
      item(1),
      item(2, { place_name: "하늘숲CC", place_id: SKY, overridden: ["place", "tee"] }),
      item(3, { cancelled: true, overridden: ["place"], place_name: "닫은CC" }),
    ]);
    expect(carriedPlaces(p, TZ, t)).toEqual([
      'events.plan.carryItem:{"month":2,"name":"하늘숲CC"}',
    ]);
  });

  it("공유 글·카드는 저장된 회차를 줄마다 보여 준다", () => {
    const p = plan([item(1), item(7, { cancelled: true })]);
    const rows = planRows(p, {}, NOW, TZ);
    const text = planShareText(p, rows, true, t);
    expect(text.split("\n").slice(3)).toEqual([
      'events.plan.dayLabel:{"date":"events.plan.shortDate:{\\"month\\":1,\\"day\\":20}","weekday":"events.repeat.wd0"} 솔빛CC 07:42',
      'events.plan.dayLabel:{"date":"events.plan.shortDate:{\\"month\\":7,\\"day\\":21}","weekday":"events.repeat.wd0"} events.plan.off',
    ]);
    const card = planCardModel(p, rows, true, "굿샷", t);
    expect(card.clubName).toBe("굿샷");
    expect(card.sections[0]?.rows.map((r) => [r.meta, r.value])).toEqual([
      ["솔빛CC", "07:42"],
      ["events.plan.off", "events.plan.offShort"],
    ]);
  });
});
