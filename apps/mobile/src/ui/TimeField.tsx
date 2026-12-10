import { PickerField, type PickerFieldProps } from './PickerField';

/** 시각 입력 — 값 'HH:mm', 표시 '오전 7:00'. 웹은 브라우저 기본 선택기 */
export function TimeField(props: PickerFieldProps) {
  return <PickerField mode="time" {...props} />;
}
