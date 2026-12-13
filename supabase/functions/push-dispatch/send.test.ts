import { assertEquals, assertExists } from 'https://deno.land/std@0.224.0/assert/mod.ts';

import { resetWebPushServerCache, sendWebPush } from './send.ts';
import { generateSubscriptionKeys } from './vapid_keys.ts';

async function generateWebPushFormatVapid(): Promise<{ publicKey: string; privateKey: string }> {
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ]);
  const pubRaw = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey));
  const jwk = await crypto.subtle.exportKey('jwk', kp.privateKey);
  let bin = '';
  for (let i = 0; i < pubRaw.length; i++) bin += String.fromCharCode(pubRaw[i]!);
  const publicKey = btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const privateKey = jwk.d!;
  return { publicKey, privateKey };
}

Deno.test('sendWebPush: aes128gcm + VAPID Authorization, 본문은 암호문 (fetch mock)', async () => {
  resetWebPushServerCache();
  const vapid = await generateWebPushFormatVapid();
  const subKeys = await generateSubscriptionKeys();
  const endpoint = 'https://push.example.test/v1/send/subscription-abc';
  const plaintext = JSON.stringify({
    title: '공지',
    body: '본문',
    title_key: 'push.notice.created.title',
    body_key: 'push.notice.created.body',
    params: { title: 'hello-plain' },
    deeplink: '/notice/1',
    count: 1,
  });

  const box: { current?: { url: string; init: RequestInit } } = {};
  const originalFetch = globalThis.fetch;
  globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    box.current = { url, init: init ?? {} };
    return Promise.resolve(new Response(null, { status: 201 }));
  }) as typeof fetch;

  try {
    const result = await sendWebPush({
      endpoint,
      p256dh: subKeys.p256dh,
      auth: subKeys.auth,
      payload: JSON.parse(plaintext),
      vapidPublic: vapid.publicKey,
      vapidPrivate: vapid.privateKey,
      vapidSubject: 'mailto:ops@clubuptree.app',
    });
    assertEquals(result.ok, true);

    assertExists(box.current);
    const captured = box.current;
    assertEquals(captured.url, endpoint);
    const headers = new Headers(captured.init.headers);
    assertEquals(headers.get('Content-Encoding'), 'aes128gcm');
    const auth = headers.get('Authorization') ?? '';
    assertEquals(auth.startsWith('vapid t='), true);
    assertEquals(auth.includes(', k='), true);
    // aes128gcm: Crypto-Key 헤더 대신 본문 binary header에 keyid (RFC 8291)

    const body = captured.init.body;
    assertExists(body);
    let bytes: Uint8Array;
    if (body instanceof ArrayBuffer) {
      bytes = new Uint8Array(body);
    } else if (body instanceof Uint8Array) {
      bytes = body;
    } else if (typeof body === 'string') {
      bytes = new TextEncoder().encode(body);
    } else {
      throw new Error('unexpected body type');
    }
    assertEquals(bytes.length > 0, true);
    const asText = new TextDecoder().decode(bytes);
    assertEquals(asText.includes('hello-plain'), false);
    assertEquals(asText.includes('push.notice.created.title'), false);
  } finally {
    globalThis.fetch = originalFetch;
    resetWebPushServerCache();
  }
});
