import { Pressable } from "react-native";

import type { PickerInputProps } from "./pickerInput.types";

/**
 * Native 자리 — 2차(네이티브 출시)에서 OS 날짜·시간 피커를 연결한다.
 * 그때까지는 보이는 필드만 그리고 값은 바꾸지 않는다(1차는 웹앱, ADR-07).
 */
export function PickerInput({ mode, value, accessibilityLabel, children }: PickerInputProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ text: value }}
      accessibilityHint={mode}
    >
      {children}
    </Pressable>
  );
}
