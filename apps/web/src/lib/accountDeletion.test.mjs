import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  AccountDeletionError,
  parseAccountDeletionStatus,
} from "./accountDeletion.ts";
import { parseAuthProviders } from "./authProviders.ts";

describe("accountDeletion parse", () => {
  it("pending 상태를 읽는다", () => {
    assert.deepEqual(
      parseAccountDeletionStatus({
        status: "pending",
        scheduled_at: "2026-06-20T00:00:00Z",
      }),
      { status: "pending", scheduled_at: "2026-06-20T00:00:00Z" },
    );
  });

  it("이상한 값은 none으로 떨어진다", () => {
    assert.deepEqual(parseAccountDeletionStatus(null), {
      status: "none",
      scheduled_at: null,
    });
  });

  it("OWNER_TRANSFER_REQUIRED 오류 객체를 만든다", () => {
    const err = new AccountDeletionError("OWNER_TRANSFER_REQUIRED", [], [
      { club_id: "11111111-1111-4111-8111-111111111111", name: "혼자골프", solo: true },
    ]);
    assert.equal(err.code, "OWNER_TRANSFER_REQUIRED");
    assert.equal(err.soloClubs[0]?.name, "혼자골프");
  });
});

describe("authProviders", () => {
  it("비면 kakao,email 기본", () => {
    assert.deepEqual(parseAuthProviders(undefined), ["kakao", "email"]);
  });

  it("google을 켠다", () => {
    assert.deepEqual(parseAuthProviders("kakao,google,email"), [
      "kakao",
      "google",
      "email",
    ]);
  });
});
