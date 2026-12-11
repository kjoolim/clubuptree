import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { clubInitial, formatDateOnly, formatDateTime } from "./format.ts";

describe("format (T-081, Asia/Seoul)", () => {
  it("KST로 날짜·시간을 포맷한다", () => {
    // 2026-06-20 22:00 UTC = 2026-06-21 07:00 KST
    const label = formatDateTime("2026-06-20T22:00:00.000Z", "ko");
    assert.match(label, /6월/);
    assert.match(label, /21/);
  });

  it("만료일은 날짜만 (KST)", () => {
    // 2026-12-31 00:00 KST
    const label = formatDateOnly("2026-12-30T15:00:00.000Z", "ko");
    assert.match(label, /2026/);
    assert.match(label, /12/);
    assert.match(label, /31/);
  });

  it("클럽 이니셜", () => {
    assert.equal(clubInitial("위시티 자이"), "위");
    assert.equal(clubInitial(""), "?");
  });
});
