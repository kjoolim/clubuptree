import { registerServiceWorker } from '../pwa/registerServiceWorker.web';
import type { PushRegistrar, PushSubscriptionPayload } from './types';
import { getVapidPublicKey } from './vapidPublicKey';

function urlBase64ToUint8Array(base64String: string) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) output[i] = raw.charCodeAt(i);
  return output;
}

function subscriptionToPayload(sub: PushSubscription): PushSubscriptionPayload {
  const json = sub.toJSON();
  return {
    endpoint: sub.endpoint,
    keys: {
      p256dh: json.keys?.p256dh,
      auth: json.keys?.auth,
    },
  };
}

/** Web PushRegistrar — service worker + PushManager (VAPID public key via EXPO_PUBLIC_VAPID_PUBLIC_KEY). */
export const pushRegistrar: PushRegistrar = {
  async register() {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window)) {
      return null;
    }
    const vapid = getVapidPublicKey();
    if (!vapid) return null;

    if (!(await registerServiceWorker())) return null;
    const ready = await navigator.serviceWorker.ready;
    const existing = await ready.pushManager.getSubscription();
    if (existing) return subscriptionToPayload(existing);

    const sub = await ready.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapid),
    });
    return subscriptionToPayload(sub);
  },

  async current() {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return null;
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager?.getSubscription();
    return sub ? subscriptionToPayload(sub) : null;
  },

  async unregister() {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    if (sub) await sub.unsubscribe();
  },
};
