import { View } from "react-native";

import { text } from "../../ui/tokens";
import type { PickerInputProps } from "./pickerInput.types";

type PickerElement = HTMLInputElement & { showPicker?: () => void };

/** Web: 보이는 필드 위에 투명한 <input type="date|time">을 덮어 브라우저 기본 선택기를 연다 */
export function PickerInput({ mode, value, onChange, accessibilityLabel, children }: PickerInputProps) {
  return (
    <View style={{ position: "relative" }}>
      {children}
      <input
        type={mode}
        value={value}
        aria-label={accessibilityLabel}
        onChange={(e) => onChange(e.currentTarget.value)}
        onClick={(e) => {
          try {
            (e.currentTarget as PickerElement).showPicker?.();
          } catch {
            // showPicker는 사용자 제스처가 아니거나 미지원이면 던진다. 기본 동작에 맡긴다.
          }
        }}
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          opacity: 0,
          border: 0,
          margin: 0,
          padding: 0,
          cursor: "pointer",
          // iOS Safari는 16px 미만 입력에 포커스하면 화면을 확대한다
          fontSize: text.label.fontSize,
        }}
      />
    </View>
  );
}
