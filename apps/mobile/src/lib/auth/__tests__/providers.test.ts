import { DEFAULT_AUTH_PROVIDERS, parseAuthProviders } from "../providers";

describe("EXPO_PUBLIC_AUTH_PROVIDERS (FR-A00, 03 §5.1a)", () => {
  it("비어 있으면 기본값 kakao,email — Google은 숨긴다 (TC-AUTH-10)", () => {
    expect(parseAuthProviders(undefined)).toEqual(["kakao", "email"]);
    expect(parseAuthProviders("")).toEqual([...DEFAULT_AUTH_PROVIDERS]);
  });

  it("적은 수단만, 정해진 순서로 쓴다(대소문자·공백 무시)", () => {
    expect(parseAuthProviders(" Email , google,kakao ")).toEqual(["kakao", "google", "email"]);
  });

  it("모르는 이름은 버리고, 남는 게 없으면 기본값", () => {
    expect(parseAuthProviders("kakao,naver")).toEqual(["kakao"]);
    expect(parseAuthProviders("naver")).toEqual(["kakao", "email"]);
  });

  it("예전 EXPO_PUBLIC_APPLE_AUTH=1도 Apple을 켠다", () => {
    expect(parseAuthProviders("kakao,email", "1")).toEqual(["kakao", "apple", "email"]);
  });
});
