import { router, type Href } from 'expo-router';

/**
 * PWA는 시스템 뒤로가 없어 헤더 back이 필수.
 * 스택이 있으면 back, 없으면(새로고침·직접 진입) 부모 경로로 replace.
 */
export function goBackOrReplace(fallbackHref?: Href): void {
  if (router.canGoBack()) router.back();
  else if (fallbackHref) router.replace(fallbackHref);
}
