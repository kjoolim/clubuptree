/**
 * 내가 확인해야 하는 경기 (SCR-201 "확인 요청", FR-B03):
 * 확인 대기·내가 참가·내가 입력하지 않음.
 * 족구: 입력자와 다른 편만. 골프 등(동반자 모두 side=1): 참가 동반자면 확인 (confirm_match와 동일).
 */
export function needsMyConfirmation(input: {
  status: string;
  enteredBy: string;
  mySide: number | null;
  enteredSide: number | null;
  userId: string | undefined;
  /** 없으면 족구 규칙(다른 편). golf 등은 같은 side여도 동반자 확인 */
  sport?: string;
}): boolean {
  if (input.status !== "pending") return false;
  if (input.mySide == null || !input.userId) return false;
  if (input.enteredBy === input.userId) return false;
  if (input.sport && input.sport !== "jokgu") {
    return true;
  }
  return input.enteredSide == null || input.mySide !== input.enteredSide;
}
