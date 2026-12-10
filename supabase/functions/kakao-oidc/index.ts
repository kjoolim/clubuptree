// T-010 Edge: kakao-oidc (로그인 전 호출이라 verify_jwt=false, config.jsonc)
import { createHandler, readConfig } from './handler.ts';

Deno.serve(
  createHandler({
    config: () => readConfig((key) => Deno.env.get(key)),
    fetch: (input, init) => fetch(input, init),
  }),
);
