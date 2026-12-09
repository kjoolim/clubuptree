const WARN =
  '[push] EXPO_PUBLIC_VAPID_PUBLIC_KEY is empty; web push registration disabled';

/** True when a non-empty VAPID public key is configured (no side effects). */
export function isVapidPublicKeyConfigured(): boolean {
  return Boolean(process.env.EXPO_PUBLIC_VAPID_PUBLIC_KEY?.trim());
}

/**
 * Returns the VAPID public key, or null when missing.
 * Warns once per call site expectation: empty key disables web push.
 */
export function getVapidPublicKey(): string | null {
  const vapid = process.env.EXPO_PUBLIC_VAPID_PUBLIC_KEY?.trim() ?? '';
  if (!vapid) {
    console.warn(WARN);
    return null;
  }
  return vapid;
}
