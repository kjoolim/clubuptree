/** 금액 입력용: 숫자만 남기고 정수로 (CLU-186) */
export function parseAmountDigits(raw: string): number {
  const digits = raw.replace(/[^\d]/g, '');
  if (!digits) return 0;
  return Number.parseInt(digits, 10);
}

/** 표시용 천 단위 콤마 */
export function formatAmountComma(amount: number): string {
  if (!Number.isFinite(amount) || amount < 0) return '0';
  return Math.floor(amount).toLocaleString('ko-KR');
}

/** TextInput에 넣을 콤마 문자열 */
export function formatAmountInput(raw: string): string {
  const n = parseAmountDigits(raw);
  if (!raw.replace(/[^\d]/g, '')) return '';
  return formatAmountComma(n);
}
