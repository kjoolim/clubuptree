import { mediaErrorMessageKey } from "../errors";

describe("mediaErrorMessageKey", () => {
  it("한도·중복·권한·매직·네트워크 코드를 i18n 키로 바꾼다", () => {
    expect(mediaErrorMessageKey("QUOTA_EXCEEDED")).toBe("errors.storage.quotaExceeded");
    expect(mediaErrorMessageKey("DUPLICATE_MEDIA")).toBe("errors.storage.duplicate");
    expect(mediaErrorMessageKey("FORBIDDEN")).toBe("errors.storage.forbidden");
    expect(mediaErrorMessageKey("MAGIC_MISMATCH")).toBe("errors.storage.magicMismatch");
    expect(mediaErrorMessageKey("NETWORK")).toBe("errors.storage.network");
    expect(mediaErrorMessageKey("WEIRD")).toBe("errors.storage.internal");
  });
});
