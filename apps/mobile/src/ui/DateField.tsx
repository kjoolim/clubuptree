import { PickerField, type PickerFieldProps } from './PickerField';

/** 날짜 입력 — 값 'YYYY-MM-DD', 표시 '12월 19일 (토)'. 웹은 브라우저 기본 선택기 */
export function DateField(props: PickerFieldProps) {
  return <PickerField mode="date" {...props} />;
}
