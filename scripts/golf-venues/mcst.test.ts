// node --test scripts/golf-venues/mcst.test.ts (TC-GV-10 단위 부분)
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import {
  diffVenues,
  displayName,
  formatImportStats,
  importFromCsv,
  nameKey,
  parseCsv,
  toUpsertSql,
  toVenueRows,
} from "./mcst.ts";

const sample = readFileSync(new URL("./fixtures/sample.csv", import.meta.url), "utf8");

test("BOM·따옴표가 있는 CSV를 읽는다", () => {
  const rows = parseCsv(sample);
  assert.equal(rows[0]?.[0], "지역");
  assert.equal(rows.at(-1)?.[1], '세종 "예시" 골프클럽');
});

test("회원제·대중제로 나뉜 같은 골프장은 한 줄로 합친다", () => {
  const { venues, stats } = importFromCsv(parseCsv(sample));
  assert.equal(venues.length, 4);
  assert.equal(stats.bodyRows, 5);
  assert.equal(stats.skippedEmptyName, 0);
  assert.equal(stats.mergedSameVenue, 1);
  assert.equal(stats.venues, 4);
  assert.match(formatImportStats(stats), /CSV 5줄 → 빈 이름 0줄 건너뜀, 같은 골프장 합침 1줄 → 4곳/);
  const nuri = venues.find((v) => v.name === "누리레이크GC");
  assert.equal(nuri?.holes_total, 27);
  assert.equal(nuri?.ownership, "회원제·대중제");
  assert.equal(nuri?.source_key, "51130:누리레이크");
});

test("시군구가 없는 곳은 시도 코드로 키를 만든다", () => {
  const sejong = toVenueRows(parseCsv(sample)).find((v) => v.sido === "세종");
  assert.equal(sejong?.source_key, "36:세종예시");
  assert.equal(sejong?.sigungu, null);
});

test("머리글이 다르면 멈춘다", () => {
  assert.throws(() => toVenueRows([["이름", "홀"]]), /머리글/);
});

test("두 번째 실행은 새로 넣을 것도 바꿀 것도 없다", () => {
  const venues = toVenueRows(parseCsv(sample));
  const first = diffVenues(venues, []);
  assert.equal(first.insert.length, 4);
  const second = diffVenues(venues, venues);
  assert.deepEqual([second.insert.length, second.update.length, second.unchanged], [0, 0, 4]);
});

test("홀 수가 바뀐 곳만 갱신한다", () => {
  const venues = toVenueRows(parseCsv(sample));
  const old = venues.map((v) => (v.name === "하늘레이크CC" ? { ...v, holes_total: 9 } : v));
  const d = diffVenues(venues, old);
  assert.deepEqual(
    d.update.map((v) => v.name),
    ["하늘레이크CC"],
  );
  assert.equal(d.unchanged, 3);
});

test("SQL 출력은 작은따옴표를 이스케이프하고 on conflict로 멱등이다", () => {
  const sql = toUpsertSql([{ ...toVenueRows(parseCsv(sample))[0]!, name: "O'Neil CC" }]);
  assert.match(sql, /'O''Neil CC'/);
  assert.match(sql, /on conflict \(source, source_key\) do update/);
});

test("이름에 붙은 운영 구분을 떼고 같은 골프장으로 묶는다", () => {
  assert.equal(displayName("레이크우드 골프장(비회원제)"), "레이크우드 골프장");
  assert.equal(displayName("일동레이크대중제골프장"), "일동레이크골프장");
  assert.equal(displayName("대중제"), "대중제");
  assert.equal(nameKey("일동레이크골프장"), nameKey("일동레이크 골프클럽"));
  assert.equal(nameKey("솔빛 레이크 C.C"), "솔빛레이크");
});
