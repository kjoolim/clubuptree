import type { ReactNode } from "react";

export type PickerInputProps = {
  mode: "date" | "time";
  /** date: YYYY-MM-DD, time: HH:mm (빈 문자열 = 미입력) */
  value: string;
  onChange: (value: string) => void;
  accessibilityLabel: string;
  /** 화면에 보이는 필드 모양 (웹은 그 위에 투명 입력을 덮는다) */
  children: ReactNode;
};
