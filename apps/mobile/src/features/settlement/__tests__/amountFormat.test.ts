import { formatAmountComma, formatAmountInput, parseAmountDigits } from '../amountFormat';

describe('amountFormat (CLU-186)', () => {
  it('숫자만 파싱한다', () => {
    expect(parseAmountDigits('12,345원')).toBe(12345);
    expect(parseAmountDigits('')).toBe(0);
  });

  it('천 단위 콤마를 붙인다', () => {
    expect(formatAmountComma(1234567)).toBe('1,234,567');
    expect(formatAmountInput('1000')).toBe('1,000');
  });
});
