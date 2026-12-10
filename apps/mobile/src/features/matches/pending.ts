/**
 * 내가 확인해야 하는 경기 (SCR-201 "확인 요청", FR-B03): 확인 대기 중이고, 내가 참가했고,
 * 내가 입력하지 않았고, 입력한 사람과 다른 편일 때
 */
export function needsMyConfirmation(input: {
  status: string;
  enteredBy: string;
  mySide: number | null;
  enteredSide: number | null;
  userId: string | undefined;
}): boolean {
  return (
    input.status === "pending" &&
    input.mySide != null &&
    input.enteredBy !== input.userId &&
    (input.enteredSide == null || input.mySide !== input.enteredSide)
  );
}
