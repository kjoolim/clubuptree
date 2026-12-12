import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  appBylawUrl,
  appEventUrl,
  appMatchUrl,
  resolveAppUrl,
  resolveSiteUrl,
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

  it("SITE_URL이 있으면 그대로 쓰고 trailing slash를 제거한다", () => {
    const warnings = [];
    assert.equal(
      resolveSiteUrl({ NEXT_PUBLIC_SITE_URL: "https://site.example.test/" }, (m) =>
        warnings.push(m),
      ),
      "https://site.example.test",
    );
    assert.equal(warnings.length, 0);
  });

  it("SITE_URL이 없으면 Vercel URL + 경고 (미소유 도메인 기본값 없음)", () => {
    const warnings = [];
    assert.equal(
      resolveSiteUrl({ VERCEL_URL: "clubuptree-web-abc.vercel.app" }, (m) => warnings.push(m)),
      "https://clubuptree-web-abc.vercel.app",
    );
    assert.match(warnings[0] ?? "", /NEXT_PUBLIC_SITE_URL/);
  });

  it("SITE_URL·Vercel이 모두 없으면 localhost", () => {
    const warnings = [];
    assert.equal(resolveSiteUrl({}, (m) => warnings.push(m)), "http://localhost:3000");
    assert.match(warnings[0] ?? "", /localhost:3000/);
  });

  it("APP_URL이 없으면 localhost:8081 + 경고", () => {
    const warnings = [];
    assert.equal(resolveAppUrl({}, (m) => warnings.push(m)), "http://localhost:8081");
    assert.match(warnings[0] ?? "", /NEXT_PUBLIC_APP_URL/);
  });
});
