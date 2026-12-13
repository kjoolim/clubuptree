"use client";

import { getBrowserAuthClient } from "./authClient";

const PENDING_KEY = "clubuptree.kakao.pending";
export const KAKAO_CALLBACK_PATH = "/auth/kakao";

type Pending = {
  state: string;
  nonce: string;
  redirectUri: string;
  returnTo: string;
};

function base64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function randomToken(): string {
  const bytes = new Uint8Array(32);
  globalThis.crypto.getRandomValues(bytes);
  return base64Url(bytes);
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === "object" && !Array.isArray(v);
}

/** 지금 열린 origin 기준 (03 §5.1 — 설정 도메인 하드코딩 금지) */
export function getKakaoRedirectUri(): string {
  return `${window.location.origin}${KAKAO_CALLBACK_PATH}`;
}

export async function startKakaoLogin(returnTo: string): Promise<void> {
  const pending: Pending = {
    state: randomToken(),
    nonce: randomToken(),
    redirectUri: getKakaoRedirectUri(),
    returnTo,
  };
  const client = getBrowserAuthClient();
  const { data, error } = await client.functions.invoke("kakao-oidc", {
    body: {
      action: "authorize",
      redirect_uri: pending.redirectUri,
      state: pending.state,
      nonce: await sha256Hex(pending.nonce),
    },
  });
  if (error) throw error;
  if (!isRecord(data) || typeof data.url !== "string" || !data.url.startsWith("https://kauth.kakao.com/")) {
    throw new Error("KAKAO_AUTHORIZE_FAILED");
  }
  sessionStorage.setItem(PENDING_KEY, JSON.stringify(pending));
  window.location.assign(data.url);
}

function takePending(): Pending | null {
  const raw = sessionStorage.getItem(PENDING_KEY);
  sessionStorage.removeItem(PENDING_KEY);
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<Pending>;
    if (
      typeof value.state === "string" &&
      typeof value.nonce === "string" &&
      typeof value.redirectUri === "string" &&
      typeof value.returnTo === "string"
    ) {
      return {
        state: value.state,
        nonce: value.nonce,
        redirectUri: value.redirectUri,
        returnTo: value.returnTo,
      };
    }
  } catch {
    // ignore
  }
  return null;
}

export type KakaoCompleteResult =
  | { ok: true; returnTo: string }
  | { ok: false; code: string };

export async function completeKakaoLogin(params: {
  code?: string | null;
  state?: string | null;
  error?: string | null;
}): Promise<KakaoCompleteResult> {
  const pending = takePending();
  if (params.error) {
    return {
      ok: false,
      code: params.error === "access_denied" ? "KAKAO_CANCELLED" : "OAUTH_FAILED",
    };
  }
  if (!pending || !params.code || !params.state || params.state !== pending.state) {
    return { ok: false, code: "OAUTH_FAILED" };
  }
  const client = getBrowserAuthClient();
  const { data, error } = await client.functions.invoke("kakao-oidc", {
    body: {
      action: "exchange",
      redirect_uri: pending.redirectUri,
      code: params.code,
    },
  });
  if (error) return { ok: false, code: "OAUTH_FAILED" };
  if (!isRecord(data) || typeof data.id_token !== "string") {
    return { ok: false, code: "OAUTH_FAILED" };
  }
  const { error: signError } = await client.auth.signInWithIdToken({
    provider: "kakao",
    token: data.id_token,
    nonce: pending.nonce,
  });
  if (signError) return { ok: false, code: "OAUTH_FAILED" };
  return { ok: true, returnTo: pending.returnTo };
}
