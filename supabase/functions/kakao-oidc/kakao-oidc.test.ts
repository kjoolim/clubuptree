import { assert, assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';

import {
  createHandler,
  kakaoEmailVerified,
  KAKAO_SCOPES,
  readConfig,
  type EmailCheckInput,
  type EmailCheckResult,
  type KakaoOidcConfig,
} from './handler.ts';

const REDIRECT = 'https://app.example/auth/kakao';
const NONCE_HASH = 'a'.repeat(64);
const STATE = 'state_0123456789abcdef';

const config: KakaoOidcConfig = {
  restApiKey: 'rest-key',
  clientSecret: 'client-secret',
  redirectUris: [REDIRECT],
};

type FetchCall = { url: string; body: string; authorization: string | null };

const verifiedUser = {
  id: 4242,
  kakao_account: { email: 'k@x.com', is_email_valid: true, is_email_verified: true },
};

function tokenOk() {
  return new Response(JSON.stringify({ id_token: 'h.p.s', access_token: 'kakao-at' }), {
    status: 200,
  });
}

function setup(
  kakaoResponse: Response | Error = tokenOk(),
  cfg: KakaoOidcConfig | null = config,
  opts: {
    user?: Response | Error;
    check?: EmailCheckResult | Error;
    caller?: string | null;
  } = {},
) {
  const calls: FetchCall[] = [];
  const checks: EmailCheckInput[] = [];
  const callerHeaders: (string | null)[] = [];
  const handler = createHandler({
    config: () => cfg,
    fetch: (input, init) => {
      const headers = new Headers(init?.headers);
      calls.push({
        url: String(input),
        body: String(init?.body ?? ''),
        authorization: headers.get('Authorization'),
      });
      const res = String(input).startsWith('https://kapi.kakao.com/v2/user/me')
        ? (opts.user ?? new Response(JSON.stringify(verifiedUser), { status: 200 }))
        : kakaoResponse;
      if (res instanceof Error) return Promise.reject(res);
      return Promise.resolve(res);
    },
    getCaller: (authorization) => {
      callerHeaders.push(authorization);
      return Promise.resolve(opts.caller ?? null);
    },
    checkEmail: (input) => {
      checks.push(input);
      if (opts.check instanceof Error) return Promise.reject(opts.check);
      return Promise.resolve(opts.check ?? { conflict: false });
    },
  });
  return { handler, calls, checks, callerHeaders };
}

function post(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request('http://localhost/kakao-oidc', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
}

async function errorCode(res: Response): Promise<string> {
  const body = await res.json();
  return body.error.code;
}

Deno.test('인가 주소는 openid·닉네임·프로필 사진·카카오계정 이메일을 요청한다 (FR-A34)', async () => {
  const { handler, calls } = setup();
  const res = await handler(
    post({ action: 'authorize', redirect_uri: REDIRECT, state: STATE, nonce: NONCE_HASH }),
  );
  assertEquals(res.status, 200);
  const url = new URL((await res.json()).url);
  assertEquals(url.origin + url.pathname, 'https://kauth.kakao.com/oauth/authorize');
  assertEquals(url.searchParams.get('client_id'), 'rest-key');
  assertEquals(url.searchParams.get('redirect_uri'), REDIRECT);
  assertEquals(url.searchParams.get('response_type'), 'code');
  assertEquals(url.searchParams.get('scope'), 'openid,profile_nickname,profile_image,account_email');
  assertEquals(url.searchParams.get('state'), STATE);
  assertEquals(url.searchParams.get('nonce'), NONCE_HASH);
  assert(!url.toString().includes('client-secret'));
  assertEquals(calls.length, 0);
  assert(KAKAO_SCOPES.includes('account_email'));
});

Deno.test('코드 교환은 client_secret을 서버에서만 붙이고 id_token·email_verified만 돌려준다', async () => {
  const { handler, calls, checks } = setup(
    new Response(
      JSON.stringify({ id_token: 'h.p.s', access_token: 'kakao-at', refresh_token: 'kakao-rt' }),
      { status: 200 },
    ),
  );
  const res = await handler(post({ action: 'exchange', redirect_uri: REDIRECT, code: 'c0de' }));
  assertEquals(res.status, 200);
  assertEquals(await res.json(), { id_token: 'h.p.s', email_verified: true });
  assertEquals(calls.length, 2);
  assertEquals(calls[0].url, 'https://kauth.kakao.com/oauth/token');
  const form = new URLSearchParams(calls[0].body);
  assertEquals(form.get('grant_type'), 'authorization_code');
  assertEquals(form.get('client_id'), 'rest-key');
  assertEquals(form.get('client_secret'), 'client-secret');
  assertEquals(form.get('redirect_uri'), REDIRECT);
  assertEquals(form.get('code'), 'c0de');
  // 사용자 정보는 카카오 access token으로 서버에서만 조회한다
  assertEquals(calls[1].url, 'https://kapi.kakao.com/v2/user/me');
  assertEquals(calls[1].authorization, 'Bearer kakao-at');
  assertEquals(checks, [{ sub: '4242', email: 'k@x.com', verified: true, caller: null }]);
});

Deno.test('카카오가 유효·인증 둘 다 참일 때만 email_verified (FR-A34 ②)', () => {
  assertEquals(kakaoEmailVerified({ email: 'a@x.com', is_email_valid: true, is_email_verified: true }), true);
  assertEquals(kakaoEmailVerified({ email: 'a@x.com', is_email_valid: true, is_email_verified: false }), false);
  assertEquals(kakaoEmailVerified({ email: 'a@x.com', is_email_valid: false, is_email_verified: true }), false);
  assertEquals(kakaoEmailVerified({ is_email_valid: true, is_email_verified: true }), false);
  assertEquals(kakaoEmailVerified(undefined), false);
});

Deno.test('카카오 미인증 이메일이 다른 계정과 같지 않으면 로그인은 그대로 (TC-AUTH-03)', async () => {
  const { handler, checks } = setup(tokenOk(), config, {
    user: new Response(
      JSON.stringify({
        id: 7,
        kakao_account: { email: 'u@x.com', is_email_valid: true, is_email_verified: false },
      }),
      { status: 200 },
    ),
  });
  const res = await handler(post({ action: 'exchange', redirect_uri: REDIRECT, code: 'c' }));
  assertEquals(res.status, 200);
  assertEquals(await res.json(), { id_token: 'h.p.s', email_verified: false });
  assertEquals(checks[0].verified, false);
});

Deno.test('이메일 없는 카카오 계정도 로그인은 그대로 (TC-AUTH-04)', async () => {
  const { handler, checks } = setup(tokenOk(), config, {
    user: new Response(JSON.stringify({ id: 8, kakao_account: {} }), { status: 200 }),
  });
  const res = await handler(post({ action: 'exchange', redirect_uri: REDIRECT, code: 'c' }));
  assertEquals(res.status, 200);
  assertEquals((await res.json()).email_verified, false);
  assertEquals(checks[0].email, null);
});

Deno.test('미인증 이메일이 다른 계정 것이면 id_token 대신 EMAIL_LINK_REQUIRED (TC-AUTH-05)', async () => {
  const { handler } = setup(tokenOk(), config, {
    user: new Response(
      JSON.stringify({
        id: 9,
        kakao_account: { email: 'a@x.com', is_email_valid: true, is_email_verified: false },
      }),
      { status: 200 },
    ),
    check: { conflict: true, providers: ['email'] },
  });
  const res = await handler(post({ action: 'exchange', redirect_uri: REDIRECT, code: 'c' }));
  assertEquals(res.status, 409);
  const body = await res.json();
  assertEquals(body.error.code, 'EMAIL_LINK_REQUIRED');
  assertEquals(body.error.message_key, 'auth.errors.emailLinkRequired');
  assertEquals(body.error.details, { providers: ['email'], email: 'a@x.com' });
  assert(!JSON.stringify(body).includes('h.p.s'));
});

Deno.test('연결(link)은 로그인 세션이 있어야 하고, 그 사용자 id로 판정한다', async () => {
  const anon = setup();
  const denied = await anon.handler(
    post({ action: 'exchange', redirect_uri: REDIRECT, code: 'c', link: true }),
  );
  assertEquals(denied.status, 401);
  assertEquals(await errorCode(denied), 'UNAUTHENTICATED');
  assertEquals(anon.calls.length, 0);

  const signedIn = setup(tokenOk(), config, { caller: 'user-a' });
  const res = await signedIn.handler(
    post(
      { action: 'exchange', redirect_uri: REDIRECT, code: 'c', link: true },
      { Authorization: 'Bearer user-jwt' },
    ),
  );
  assertEquals(res.status, 200);
  assertEquals(signedIn.callerHeaders, ['Bearer user-jwt']);
  assertEquals(signedIn.checks[0].caller, 'user-a');
});

Deno.test('카카오 사용자 정보를 못 받으면 id_token을 주지 않고 KAKAO_UNAVAILABLE', async () => {
  const failed = setup(tokenOk(), config, { user: new Response('{}', { status: 401 }) });
  const res = await failed.handler(post({ action: 'exchange', redirect_uri: REDIRECT, code: 'c' }));
  assertEquals(res.status, 502);
  assertEquals(await errorCode(res), 'KAKAO_UNAVAILABLE');
  assertEquals(failed.checks.length, 0);

  const network = setup(tokenOk(), config, { user: new Error('down') });
  const res2 = await network.handler(post({ action: 'exchange', redirect_uri: REDIRECT, code: 'c' }));
  assertEquals(res2.status, 502);

  const noAccess = setup(new Response(JSON.stringify({ id_token: 'h.p.s' }), { status: 200 }));
  const res3 = await noAccess.handler(post({ action: 'exchange', redirect_uri: REDIRECT, code: 'c' }));
  assertEquals(res3.status, 502);
  assertEquals(await errorCode(res3), 'KAKAO_UNAVAILABLE');
});

Deno.test('이메일 확인 기록이 실패하면 INTERNAL, id_token은 주지 않는다', async () => {
  const { handler } = setup(tokenOk(), config, { check: new Error('db') });
  const res = await handler(post({ action: 'exchange', redirect_uri: REDIRECT, code: 'c' }));
  assertEquals(res.status, 500);
  assertEquals(await errorCode(res), 'INTERNAL');
});

Deno.test('허용 목록에 없는 redirect_uri는 FORBIDDEN', async () => {
  const { handler, calls } = setup();
  const res = await handler(
    post({ action: 'exchange', redirect_uri: 'https://evil.example/auth/kakao', code: 'c' }),
  );
  assertEquals(res.status, 403);
  assertEquals(await errorCode(res), 'FORBIDDEN');
  assertEquals(calls.length, 0);
});

Deno.test('형식이 틀린 요청은 VALIDATION_FAILED', async () => {
  const { handler } = setup();
  const bad = await handler(
    post({ action: 'authorize', redirect_uri: REDIRECT, state: STATE, nonce: 'raw-nonce' }),
  );
  assertEquals(bad.status, 422);
  assertEquals(await errorCode(bad), 'VALIDATION_FAILED');

  const notJson = await handler(
    new Request('http://localhost/kakao-oidc', { method: 'POST', body: 'nope' }),
  );
  assertEquals(notJson.status, 422);
  assertEquals(await errorCode(notJson), 'VALIDATION_FAILED');
});

Deno.test('카카오가 코드를 거절하면 KAKAO_AUTH_FAILED (카카오 오류 코드만 담는다)', async () => {
  const { handler } = setup(
    new Response(JSON.stringify({ error: 'invalid_grant', error_code: 'KOE320' }), {
      status: 400,
    }),
  );
  const res = await handler(post({ action: 'exchange', redirect_uri: REDIRECT, code: 'used' }));
  assertEquals(res.status, 400);
  const body = await res.json();
  assertEquals(body.error.code, 'KAKAO_AUTH_FAILED');
  assertEquals(body.error.details, { kakao_error: 'KOE320' });
});

Deno.test('OpenID Connect가 꺼져 id_token이 없으면 KAKAO_ID_TOKEN_MISSING', async () => {
  const { handler } = setup(new Response(JSON.stringify({ access_token: 'at' }), { status: 200 }));
  const res = await handler(post({ action: 'exchange', redirect_uri: REDIRECT, code: 'c' }));
  assertEquals(res.status, 502);
  assertEquals(await errorCode(res), 'KAKAO_ID_TOKEN_MISSING');
});

Deno.test('카카오에 연결하지 못하면 KAKAO_UNAVAILABLE', async () => {
  const { handler } = setup(new Error('network'));
  const res = await handler(post({ action: 'exchange', redirect_uri: REDIRECT, code: 'c' }));
  assertEquals(res.status, 502);
  assertEquals(await errorCode(res), 'KAKAO_UNAVAILABLE');
});

Deno.test('비밀값이 없으면 KAKAO_NOT_CONFIGURED', async () => {
  const { handler } = setup(undefined, null);
  const res = await handler(post({ action: 'exchange', redirect_uri: REDIRECT, code: 'c' }));
  assertEquals(res.status, 503);
  assertEquals(await errorCode(res), 'KAKAO_NOT_CONFIGURED');
});

Deno.test('POST 외 메서드는 METHOD_NOT_ALLOWED, OPTIONS는 CORS 응답', async () => {
  const { handler } = setup();
  const get = await handler(new Request('http://localhost/kakao-oidc'));
  assertEquals(get.status, 405);
  assertEquals(await errorCode(get), 'METHOD_NOT_ALLOWED');

  const preflight = await handler(new Request('http://localhost/kakao-oidc', { method: 'OPTIONS' }));
  assertEquals(preflight.status, 204);
  assert(preflight.headers.get('Access-Control-Allow-Headers')?.includes('apikey'));
});

Deno.test('readConfig는 세 값이 모두 있어야 하고 redirect 목록을 쉼표로 나눈다', () => {
  const env: Record<string, string> = {
    KAKAO_REST_API_KEY: 'k',
    KAKAO_CLIENT_SECRET: 's',
    KAKAO_REDIRECT_URIS: ' https://a.example/auth/kakao , http://localhost:8081/auth/kakao,',
  };
  const noop = () => {};
  assertEquals(readConfig((key) => env[key], noop), {
    restApiKey: 'k',
    clientSecret: 's',
    redirectUris: ['https://a.example/auth/kakao', 'http://localhost:8081/auth/kakao'],
  });
  assertEquals(
    readConfig((key) => (key === 'KAKAO_CLIENT_SECRET' ? undefined : env[key]), noop),
    null,
  );
  assertEquals(readConfig(() => undefined, noop), null);
});

Deno.test('비밀값이 비면 서버 로그에 빈 secret 이름만 남기고 값은 남기지 않는다', () => {
  const env: Record<string, string> = {
    KAKAO_REST_API_KEY: 'rest-key-VALUE-1234',
    KAKAO_CLIENT_SECRET: '   ',
    KAKAO_REDIRECT_URIS: ' , ,',
  };
  const logs: string[] = [];
  assertEquals(
    readConfig(
      (key) => env[key],
      (m) => logs.push(m),
    ),
    null,
  );
  assertEquals(logs.length, 1);
  assert(logs[0].includes('KAKAO_CLIENT_SECRET'));
  assert(logs[0].includes('KAKAO_REDIRECT_URIS'));
  assert(!logs[0].includes('KAKAO_REST_API_KEY'));
  assert(!logs[0].includes('rest-key-VALUE-1234'));

  const all: string[] = [];
  readConfig(
    () => undefined,
    (m) => all.push(m),
  );
  assertEquals(all, [
    'kakao-oidc KAKAO_NOT_CONFIGURED missing secrets: KAKAO_REST_API_KEY, KAKAO_CLIENT_SECRET, KAKAO_REDIRECT_URIS',
  ]);

  const ok: string[] = [];
  readConfig(
    (key) =>
      ({
        KAKAO_REST_API_KEY: 'k',
        KAKAO_CLIENT_SECRET: 's',
        KAKAO_REDIRECT_URIS: REDIRECT,
      })[key],
    (m) => ok.push(m),
  );
  assertEquals(ok, []);
});
