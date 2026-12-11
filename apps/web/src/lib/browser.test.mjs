import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { isKakaoInApp, kakaoOpenExternalUrl } from "./browser.ts";

describe("browser (T-081)", () => {
  it("카카오톡 UA를 인앱으로 본다", () => {
    assert.equal(
      isKakaoInApp(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 KAKAOTALK",
      ),
      true,
    );
    assert.equal(isKakaoInApp("Mozilla/5.0 (Macintosh) Safari/17"), false);
  });

  it("외부 브라우저 스킴을 만든다", () => {
    assert.equal(
      kakaoOpenExternalUrl("https://clubuptree.app/i/AB12"),
      "kakaotalk://web/openExternal?url=https%3A%2F%2Fclubuptree.app%2Fi%2FAB12",
    );
  });
});
