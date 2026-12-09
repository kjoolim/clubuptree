/** web-push 형식(base64url raw) VAPID 키 → SubtleCrypto CryptoKeyPair */

function b64urlToBytes(s: string): Uint8Array {
  const pad = '='.repeat((4 - (s.length % 4)) % 4);
  const b64 = (s + pad).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function bytesToB64url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]!);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const algo = { name: 'ECDSA', namedCurve: 'P-256' } as const;

/** VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY (url-safe base64) → CryptoKeyPair */
export async function importWebPushVapidKeys(
  publicKeyB64url: string,
  privateKeyB64url: string,
): Promise<CryptoKeyPair> {
  const pubRaw = b64urlToBytes(publicKeyB64url);
  if (pubRaw.length !== 65 || pubRaw[0] !== 0x04) {
    throw new Error('INVALID_VAPID_PUBLIC_KEY');
  }
  const d = b64urlToBytes(privateKeyB64url);
  if (d.length !== 32) {
    throw new Error('INVALID_VAPID_PRIVATE_KEY');
  }
  const x = bytesToB64url(pubRaw.slice(1, 33));
  const y = bytesToB64url(pubRaw.slice(33, 65));
  const dB64 = bytesToB64url(d);

  const publicKey = await crypto.subtle.importKey(
    'jwk',
    { kty: 'EC', crv: 'P-256', x, y, ext: true },
    algo,
    true,
    ['verify'],
  );
  const privateKey = await crypto.subtle.importKey(
    'jwk',
    { kty: 'EC', crv: 'P-256', x, y, d: dB64, ext: true },
    algo,
    true,
    ['sign'],
  );
  return { publicKey, privateKey };
}

export async function generateSubscriptionKeys(): Promise<{ p256dh: string; auth: string }> {
  const kp = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
    'deriveBits',
  ]);
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey));
  const auth = crypto.getRandomValues(new Uint8Array(16));
  return { p256dh: bytesToB64url(raw), auth: bytesToB64url(auth) };
}
