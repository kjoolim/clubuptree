import assert from "node:assert/strict";
import { test } from "node:test";

import {
  coursesSql,
  describeSuggestion,
  groupPendingSuggestions,
  holeParsGroupKey,
  isUuid,
  parseCourseSpec,
} from "./reviewLib.ts";

const VENUE = "90000000-0000-4000-8000-000000000003";

test("코스 목록 읽기: 파를 빼면 9홀 36·18홀 72", () => {
  assert.deepEqual(parseCourseSpec("레이크:9:36, 힐:9 ,전체:18"), [
    { name: "레이크", holes: 9, par: 36 },
    { name: "힐", holes: 9, par: 36 },
    { name: "전체", holes: 18, par: 72 },
  ]);
});

test("코스 목록 검증: 홀·파 범위, 이름 길이, 같은 이름, 빈 목록", () => {
  assert.throws(() => parseCourseSpec("A:6:20"), /홀은 9 또는 18/);
  assert.throws(() => parseCourseSpec("A:9:46"), /파 범위/);
  assert.throws(() => parseCourseSpec(":9:36"), /1–20자/);
  assert.throws(() => parseCourseSpec("Lake:9,lake:9"), /같은 이름/);
  assert.throws(() => parseCourseSpec(" , "), /코스가 없어요/);
});

test("제안 요약: 종류별 문구와 메모, 작성자는 쓰지 않는다", () => {
  const base = { id: "s1", created_at: "2026-12-11T01:02:03Z", venue: { name: "솔빛레이크CC" } };
  assert.equal(
    describeSuggestion({ ...base, kind: "rename", payload: { from: "레이크", name: "호수", note: "올해" } }),
    "s1  2026-12-11  솔빛레이크CC  이름 레이크 → 호수 (메모: 올해)",
  );
  assert.match(describeSuggestion({ ...base, kind: "add_course", payload: { name: "숲", holes: 9, par: 35 } }), /코스 추가 숲 9홀 파35/);
  assert.match(describeSuggestion({ ...base, kind: "par", payload: { from: 36, par: 35 } }), /파 36 → 35/);
  assert.match(describeSuggestion({ ...base, kind: "archive", payload: { name: "힐" } }), /코스 닫기 힐/);
  assert.match(describeSuggestion({ ...base, kind: "close_venue", payload: {} }), /폐업/);
  assert.match(
    describeSuggestion({
      ...base,
      kind: "hole_pars",
      payload: { from: [4, 4, 4, 4, 4, 4, 4, 4, 4], hole_pars: [4, 4, 3, 5, 4, 4, 3, 4, 6] },
    }),
    /홀 파/,
  );
  assert.match(
    describeSuggestion({ ...base, venue: null, kind: "venue_info", payload: { holes_total: 36, note: "x" } }),
    /\?  골프장 정보 \{"holes_total":36\} \(메모: x\)/,
  );
});

test("hole_pars 제안은 course_id+값으로 묶는다", () => {
  const a = {
    id: "s1",
    created_at: "2026-12-15T00:00:00Z",
    venue: { name: "A" },
    kind: "hole_pars",
    payload: { course_id: "c1", hole_pars: [4, 4, 3, 5, 4, 4, 3, 4, 6] },
  };
  const b = { ...a, id: "s2" };
  const c = {
    ...a,
    id: "s3",
    payload: { course_id: "c1", hole_pars: [4, 4, 4, 4, 4, 4, 4, 4, 4] },
  };
  const d = {
    id: "s4",
    created_at: "2026-12-15T00:00:00Z",
    venue: { name: "A" },
    kind: "rename",
    payload: { from: "a", name: "b" },
  };
  assert.equal(holeParsGroupKey(a), holeParsGroupKey(b));
  assert.notEqual(holeParsGroupKey(a), holeParsGroupKey(c));
  const groups = groupPendingSuggestions([a, d, b, c]);
  assert.equal(groups.length, 3);
  assert.equal(groups[0]!.length, 2);
  assert.equal(groups[1]!.length, 1);
  assert.equal(groups[2]!.length, 1);
});

test("코스 미리 입력 SQL: 이미 코스가 있으면 넣지 않고, 따옴표를 막는다", () => {
  const sql = coursesSql(VENUE, [{ name: "O'Lake", holes: 9, par: 36 }]);
  assert.match(sql, /'O''Lake', 9, 36, 0, true/);
  assert.match(sql, /where not exists/);
  assert.match(sql, /update public.golf_venues set verified = true/);
  assert.throws(() => coursesSql("x", []), /uuid/);
  assert.equal(isUuid(VENUE), true);
  assert.equal(isUuid(undefined), false);
});
