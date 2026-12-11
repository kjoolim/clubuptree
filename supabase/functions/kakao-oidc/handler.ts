// T-010 Edge: kakao-oidc — 카카오 OIDC 인가 주소 만들기·인가 코드 → id_token 교환 (FR-A00, 03 §5.1)
// 카카오 OIDC를 직접 돌리고, 앱은 받은 id_token으로 signInWithIdToken(또는 linkIdentity)을 부른다.
// T-010d (FR-A34, 03 §5.1a): GoTrue는 카카오 id_token의 email을 무조건 '인증됨'으로 보고 같은 이메일
// 계정에 자동 연결한다. 그래서 id_token을 주기 전에 카카오 사용자 정보로 인증 여부를 확인하고,
// 미인증 이메일이 다른 계정과 겹치면 id_token 대신 409 EMAIL_LINK_REQUIRED를 준다.
import { z } from 'https://esm.sh/zod@3.24.1';

export const KAKAO_AUTH_BASE = 'https://kauth.kakao.com';
export const KAKAO_API_BASE = 'https://kapi.kakao.com';
// account_email은 비즈 앱 + '카카오계정(이메일)' 필수 동의가 켜져 있어야 한다(⚠️ 사용자 작업, 03 §5.1).
export const KAKAO_SCOPES = ['openid', 'profile_nickname', 'profile_image', 'account_email'] as const;

export type KakaoOidcConfig = {
  restApiKey: string;
  clientSecret: string;
  redirectUris: string[];
};

export type EmailCheckInput = {
  sub: string;
  email: string | null;
  verified: boolean;
  /** link 요청이면 로그인한 사용자 id */
  caller: string | null;
};

export type EmailCheckResult = { conflict: boolean; providers?: string[] };

export type KakaoOidcDeps = {
  config: () => KakaoOidcConfig | null;
  fetch: typeof fetch;
  /** Authorization 헤더의 사용자 세션 → user id (anon 키·만료 토큰이면 null) */
  getCaller: (authorization: string | null) => Promise<string | null>;
  /** service role RPC kakao_exchange_check: 카카오 인증 결과 기록 + 미인증 이메일 겹침 판정 */
  checkEmail: (input: EmailCheckInput) => Promise<EmailCheckResult>;
};

const redirectUri = z.string().url().max(500);

const bodySchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('authorize'),
    redirect_uri: redirectUri,
    state: z.string().regex(/^[A-Za-z0-9_-]{16,128}$/),
    // 앱이 원래 nonce의 SHA-256 hex를 보낸다. GoTrue가 같은 방식으로 비교한다.
    nonce: z.string().regex(/^[0-9a-f]{64}$/),
  }),
  z.object({
    action: z.literal('exchange'),
    redirect_uri: redirectUri,
    code: z.string().min(1).max(2000),
    // 로그인한 계정에 카카오를 연결할 때(linkIdentity). 세션이 있어야 한다.
    link: z.boolean().optional(),
  }),
]);

const kakaoTokenSchema = z.object({
  id_token: z.string().min(1).optional(),
  access_token: z.string().min(1).optional(),
});

const kakaoUserSchema = z.object({
  id: z.union([z.number(), z.string()]),
  kakao_account: z
    .object({
      email: z.string().optional(),
      is_email_valid: z.boolean().optional(),
      is_email_verified: z.boolean().optional(),
    })
    .optional(),
});

/** 카카오가 유효·인증 둘 다 참으로 준 이메일만 인증된 이메일 (FR-A34 ②) */
export function kakaoEmailVerified(account: z.infer<typeof kakaoUserSchema>['kakao_account']): boolean {
  return Boolean(account?.email && account.is_email_valid === true && account.is_email_verified === true);
}

export const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function fail(
  status: number,
  code: string,
  details?: Record<string, unknown>,
  messageKey = 'auth.errors.oauthFailed',
): Response {
  return json(status, {
    error: { code, message_key: messageKey, ...(details ? { details } : {}) },
  });
}

export const KAKAO_SECRET_NAMES = [
  'KAKAO_REST_API_KEY',
  'KAKAO_CLIENT_SECRET',
  'KAKAO_REDIRECT_URIS',
] as const;

// 서버 로그에는 비어 있는 secret 이름만 남긴다. 값은 절대 넣지 않는다.
export function readConfig(
  get: (key: string) => string | undefined,
  log: (message: string) => void = console.error,
): KakaoOidcConfig | null {
  const restApiKey = get('KAKAO_REST_API_KEY')?.trim();
  const clientSecret = get('KAKAO_CLIENT_SECRET')?.trim();
  const redirectUris = (get('KAKAO_REDIRECT_URIS') ?? '')
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);
  const present: Record<(typeof KAKAO_SECRET_NAMES)[number], boolean> = {
    KAKAO_REST_API_KEY: Boolean(restApiKey),
    KAKAO_CLIENT_SECRET: Boolean(clientSecret),
    KAKAO_REDIRECT_URIS: redirectUris.length > 0,
  };
  const missing = KAKAO_SECRET_NAMES.filter((name) => !present[name]);
  if (missing.length > 0 || !restApiKey || !clientSecret) {
    log(`kakao-oidc KAKAO_NOT_CONFIGURED missing secrets: ${missing.join(', ')}`);
    return null;
  }
  return { restApiKey, clientSecret, redirectUris };
}

export function buildAuthorizeUrl(
  config: KakaoOidcConfig,
  input: { redirect_uri: string; state: string; nonce: string },
): string {
  const params = new URLSearchParams({
    client_id: config.restApiKey,
    redirect_uri: input.redirect_uri,
    response_type: 'code',
    scope: KAKAO_SCOPES.join(','),
    state: input.state,
    nonce: input.nonce,
  });
  return `${KAKAO_AUTH_BASE}/oauth/authorize?${params.toString()}`;
}

export function createHandler(deps: KakaoOidcDeps) {
  return async (req: Request): Promise<Response> => {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders });
    if (req.method !== 'POST') return fail(405, 'METHOD_NOT_ALLOWED');

    const config = deps.config();
    if (!config) return fail(503, 'KAKAO_NOT_CONFIGURED');

    let raw: unknown;
    try {
      raw = await req.json();
    } catch {
      return fail(422, 'VALIDATION_FAILED');
    }
    const parsed = bodySchema.safeParse(raw);
    if (!parsed.success) {
      return fail(422, 'VALIDATION_FAILED', {
        issues: parsed.error.issues.map((i) => i.path.join('.')),
      });
    }
    const body = parsed.data;

    if (!config.redirectUris.includes(body.redirect_uri)) {
      return fail(403, 'FORBIDDEN', { reason: 'redirect_uri_not_allowed' });
    }

    if (body.action === 'authorize') {
      return json(200, { url: buildAuthorizeUrl(config, body) });
    }

    let caller: string | null = null;
    if (body.link) {
      caller = await deps.getCaller(req.headers.get('Authorization')).catch(() => null);
      if (!caller) return fail(401, 'UNAUTHENTICATED');
    }

    let res: Response;
    try {
      res = await deps.fetch(`${KAKAO_AUTH_BASE}/oauth/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=utf-8' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          client_id: config.restApiKey,
          client_secret: config.clientSecret,
          redirect_uri: body.redirect_uri,
          code: body.code,
        }).toString(),
      });
    } catch {
      return fail(502, 'KAKAO_UNAVAILABLE');
    }

    const payload: unknown = await res.json().catch(() => null);
    if (!res.ok) {
      const kakaoError =
        payload && typeof payload === 'object' && 'error_code' in payload
          ? String((payload as { error_code: unknown }).error_code)
          : payload && typeof payload === 'object' && 'error' in payload
            ? String((payload as { error: unknown }).error)
            : `http_${res.status}`;
      return fail(400, 'KAKAO_AUTH_FAILED', { kakao_error: kakaoError });
    }

    const token = kakaoTokenSchema.safeParse(payload);
    if (!token.success || !token.data.id_token) {
      // 카카오 OpenID Connect가 꺼져 있으면 id_token 없이 access_token만 온다.
      return fail(502, 'KAKAO_ID_TOKEN_MISSING');
    }
    if (!token.data.access_token) return fail(502, 'KAKAO_UNAVAILABLE');

    // 이메일 인증 여부는 id_token에 없다(카카오 데브톡 2026-04). 확인 못 하면 id_token을 주지 않는다.
    let user: z.infer<typeof kakaoUserSchema>;
    try {
      const me = await deps.fetch(`${KAKAO_API_BASE}/v2/user/me`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${token.data.access_token}` },
      });
      const parsedUser = kakaoUserSchema.safeParse(await me.json().catch(() => null));
      if (!me.ok || !parsedUser.success) return fail(502, 'KAKAO_UNAVAILABLE');
      user = parsedUser.data;
    } catch {
      return fail(502, 'KAKAO_UNAVAILABLE');
    }

    const emailVerified = kakaoEmailVerified(user.kakao_account);
    let check: EmailCheckResult;
    try {
      check = await deps.checkEmail({
        sub: String(user.id),
        email: user.kakao_account?.email?.trim() || null,
        verified: emailVerified,
        caller,
      });
    } catch {
      return fail(500, 'INTERNAL');
    }
    if (check.conflict) {
      // 그 계정의 수단 이름만 준다(id·닉네임 없음). 이메일은 카카오가 이 사용자에게 준 본인 값이다.
      return fail(
        409,
        'EMAIL_LINK_REQUIRED',
        { providers: check.providers ?? [], email: user.kakao_account?.email ?? null },
        'auth.errors.emailLinkRequired',
      );
    }
    // access_token·refresh_token은 앱에 넘기지 않는다.
    return json(200, { id_token: token.data.id_token, email_verified: emailVerified });
  };
}
