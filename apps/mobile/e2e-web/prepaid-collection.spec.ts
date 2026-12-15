import { test } from "@playwright/test";

// CLU-186 PR2 선입금 송금→확인은 PR4 `settlement-supplement-golf.spec.ts`로 흡수.
// 이 파일은 screens.sh에서 제외됨(중복 방지).

test.describe.skip("선입금 수금 (CLU-186 PR2 → PR4로 이동)", () => {
  test("흡수됨", () => {
    // no-op
  });
});
