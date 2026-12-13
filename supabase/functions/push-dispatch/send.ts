import {
  ApplicationServer,
  PushMessageError,
  Urgency,
  type PushSubscription,
} from 'jsr:@negrel/webpush@0.5.0';

import { importWebPushVapidKeys } from './vapid_keys.ts';

export type WebPushPayload = {
  title: string;
  body: string;
  title_key: string;
  body_key: string;
  params: Record<string, unknown>;
  deeplink: string;
  count: number;
};

export type SendWebPushResult =
  | { ok: true; status: number }
  | { ok: false; status: number; gone: boolean };

let cachedServer: ApplicationServer | null = null;
let cachedKeyFingerprint = '';

async function getAppServer(
  publicKey: string,
  privateKey: string,
  subject: string,
): Promise<ApplicationServer> {
  const fp = `${publicKey}:${privateKey}:${subject}`;
  if (cachedServer && cachedKeyFingerprint === fp) return cachedServer;
  const vapidKeys = await importWebPushVapidKeys(publicKey, privateKey);
  cachedServer = await ApplicationServer.new({
    contactInformation: subject,
    vapidKeys,
  });
  cachedKeyFingerprint = fp;
  return cachedServer;
}

/** 테스트용 캐시 초기화 */
export function resetWebPushServerCache(): void {
  cachedServer = null;
  cachedKeyFingerprint = '';
}

export async function sendWebPush(input: {
  endpoint: string;
  p256dh: string;
  auth: string;
  payload: WebPushPayload;
  vapidPublic: string;
  vapidPrivate: string;
  vapidSubject: string;
}): Promise<SendWebPushResult> {
  const subscription: PushSubscription = {
    endpoint: input.endpoint,
    keys: { p256dh: input.p256dh, auth: input.auth },
  };
  const server = await getAppServer(input.vapidPublic, input.vapidPrivate, input.vapidSubject);
  const subscriber = server.subscribe(subscription);
  try {
    await subscriber.pushTextMessage(JSON.stringify(input.payload), {
      urgency: Urgency.Normal,
      ttl: 60,
    });
    return { ok: true, status: 201 };
  } catch (err) {
    if (err instanceof PushMessageError) {
      return {
        ok: false,
        status: err.response.status,
        gone: err.isGone() || err.response.status === 404,
      };
    }
    throw err;
  }
}
