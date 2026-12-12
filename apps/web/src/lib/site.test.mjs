import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  appBylawUrl,
  appEventUrl,
  appMatchUrl,
  siteEventPath,
  siteInvitePath,
} from "./site.ts";

describe("site urls (T-081 / T-026)", () => {
  it("초대 착지 경로", () => {
    assert.equal(siteInvitePath("ab3k7m"), "/i/AB3K7M");
    assert.equal(siteInvitePath("ab3k7m", "en"), "/en/i/AB3K7M");
  });

  it("일정 공유 착지 경로", () => {
    assert.equal(siteEventPath("evt-1"), "/e/evt-1");
    assert.equal(siteEventPath("evt-1", "en"), "/en/e/evt-1");
  });

  it("앱 딥링크", () => {
    assert.match(appEventUrl("e1"), /\/event\/e1$/);
    assert.match(appMatchUrl("m1"), /\/match\/m1$/);
    assert.match(appBylawUrl("c1", "제5조"), /club=c1/);
    assert.match(appBylawUrl("c1", "제5조"), /%EC%A0%9C5%EC%A1%B0|#/);
  });
});
