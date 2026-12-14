import { SW_SCRIPT_URL, type RegistrationLike } from './swUpdate';

/** Web: `/sw.js` 등록. 카톡 인앱 등 SW 미지원은 가드. */
export async function registerServiceWorker(): Promise<RegistrationLike | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }
  try {
    return (await navigator.serviceWorker.register(SW_SCRIPT_URL)) as unknown as RegistrationLike;
  } catch {
    return null;
  }
}
