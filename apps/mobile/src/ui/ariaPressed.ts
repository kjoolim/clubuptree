/**
 * 여러 개 중 고른 버튼의 웹 접근성 상태 (목업 aria-pressed).
 * react-native-web 0.21은 accessibilityState를 DOM에 옮기지 않고(disabled만 예외), RN 타입에는 aria-pressed가 없다.
 * 네이티브는 accessibilityState.selected를 읽고, 이 속성은 무시한다.
 */
export function ariaPressed(pressed: boolean | undefined): { "aria-pressed"?: boolean } {
  return pressed === undefined ? {} : { "aria-pressed": pressed };
}
