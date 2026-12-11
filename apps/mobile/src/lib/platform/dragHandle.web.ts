import type { ViewStyle } from "react-native";

/**
 * 모바일 브라우저·카톡 인앱에서 손잡이를 끌 때 페이지가 스크롤되거나 글자가 선택되지 않게 한다.
 * react-native-web은 아래 CSS 속성을 그대로 넘긴다.
 */
export const dragHandleStyle = {
  touchAction: "none",
  cursor: "grab",
  userSelect: "none",
} as unknown as ViewStyle;
