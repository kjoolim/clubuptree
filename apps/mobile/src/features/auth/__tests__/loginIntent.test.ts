import {
  parseLoginIntent,
  resolveSignedInLoginDestination,
  returnPathForLoginIntent,
} from "../loginIntent";

describe("loginIntent (T-080a)", () => {
  it("intent 쿼리를 파싱한다", () => {
    expect(parseLoginIntent("create-club")).toBe("create-club");
    expect(parseLoginIntent("join")).toBe("join");
    expect(parseLoginIntent(["join"])).toBe("join");
    expect(parseLoginIntent("other")).toBeNull();
    expect(parseLoginIntent(undefined)).toBeNull();
  });

  it("returnTo 경로를 intent별로 고른다", () => {
    expect(returnPathForLoginIntent("create-club")).toBe("/club/new");
    expect(returnPathForLoginIntent("join")).toBe("/login?intent=join");
  });

  it("프로필 설정이 필요하면 setup-profile로 보낸다", () => {
    expect(
      resolveSignedInLoginDestination({
        intent: "create-club",
        needsProfileSetup: true,
        storedReturnTo: null,
      }),
    ).toEqual({ kind: "redirect", href: "/setup-profile" });
  });

  it("create-club이면 클럽 만들기로 보낸다", () => {
    expect(
      resolveSignedInLoginDestination({
        intent: "create-club",
        needsProfileSetup: false,
        storedReturnTo: "/invite/X",
      }),
    ).toEqual({ kind: "redirect", href: "/club/new" });
  });

  it("join이면 초대 코드 입력으로 남긴다", () => {
    expect(
      resolveSignedInLoginDestination({
        intent: "join",
        needsProfileSetup: false,
        storedReturnTo: null,
      }),
    ).toEqual({ kind: "invite" });
  });

  it("returnTo에 join이 남아 있으면 초대 입력으로 해석한다", () => {
    expect(
      resolveSignedInLoginDestination({
        intent: null,
        needsProfileSetup: false,
        storedReturnTo: "/login?intent=join",
      }),
    ).toEqual({ kind: "invite" });
  });

  it("intent·returnTo 없으면 홈(index)으로 보낸다", () => {
    expect(
      resolveSignedInLoginDestination({
        intent: null,
        needsProfileSetup: false,
        storedReturnTo: null,
      }),
    ).toEqual({ kind: "redirect", href: "/" });
  });

  it("안전한 returnTo는 그대로 리다이렉트한다", () => {
    expect(
      resolveSignedInLoginDestination({
        intent: null,
        needsProfileSetup: false,
        storedReturnTo: "/events/1?x=1",
      }),
    ).toEqual({ kind: "redirect", href: "/events/1?x=1" });
  });

  it("위험한 returnTo는 홈으로 보낸다", () => {
    for (const storedReturnTo of [
      "//evil.example",
      "/\\evil",
      "https://evil",
      "javascript:alert(1)",
      "/%2Fevil",
      "/%5Cevil",
      "",
      null,
    ]) {
      expect(
        resolveSignedInLoginDestination({
          intent: null,
          needsProfileSetup: false,
          storedReturnTo,
        }),
      ).toEqual({ kind: "redirect", href: "/" });
    }
  });
});
