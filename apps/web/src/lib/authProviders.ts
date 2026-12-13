/** 웹 계정 삭제 로그인 수단 (FR-W08, 앱 `parseAuthProviders`와 동일 규칙) */

export type AuthProviderId = "kakao" | "google" | "apple" | "email";

const ALL: readonly AuthProviderId[] = ["kakao", "google", "apple", "email"];
export const DEFAULT_AUTH_PROVIDERS: readonly AuthProviderId[] = ["kakao", "email"];

/**
 * `NEXT_PUBLIC_AUTH_PROVIDERS`(없으면 `EXPO_PUBLIC_AUTH_PROVIDERS`) 쉼표 목록.
 * 비면 kakao,email. Google·Apple은 콘솔 설정 후 추가.
 */
export function parseAuthProviders(
  raw: string | undefined,
  appleFlag?: string,
): AuthProviderId[] {
  const listed = (raw ?? "")
    .split(",")
    .map((v) => v.trim().toLowerCase())
    .filter((v): v is AuthProviderId => (ALL as readonly string[]).includes(v));
  const base = listed.length > 0 ? listed : [...DEFAULT_AUTH_PROVIDERS];
  if (appleFlag === "1" && !base.includes("apple")) base.push("apple");
  return ALL.filter((p) => base.includes(p));
}

export function getAuthProviders(
  env: NodeJS.ProcessEnv = process.env,
): AuthProviderId[] {
  return parseAuthProviders(
    env.NEXT_PUBLIC_AUTH_PROVIDERS?.trim() || env.EXPO_PUBLIC_AUTH_PROVIDERS?.trim(),
    env.NEXT_PUBLIC_APPLE_AUTH?.trim() || env.EXPO_PUBLIC_APPLE_AUTH?.trim(),
  );
}
