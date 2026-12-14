import { resolveTextScale, scalePx, scaleTextTokens, TEXT_SCALE_LARGE } from '../textScale';
import { text } from '../tokens';

describe('textScale (T-092, UX-05)', () => {
  it('큰 글자는 1.3배다 (OS 확대는 allowFontScaling)', () => {
    expect(TEXT_SCALE_LARGE).toBe(1.3);
    expect(resolveTextScale('large')).toBe(1.3);
    expect(resolveTextScale('normal')).toBe(1);
  });

  it('scaleTextTokens는 body를 키운다', () => {
    const scaled = scaleTextTokens(1.3);
    expect(scaled.body.fontSize).toBe(Math.round(text.body.fontSize * 1.3));
    expect(scaled.body.lineHeight).toBe(Math.round(text.body.lineHeight * 1.3));
    expect(scaleTextTokens(1)).toBe(text);
  });

  it('scalePx는 반올림한다', () => {
    expect(scalePx(15, 1.3)).toBe(20);
    expect(scalePx(24, 1)).toBe(24);
  });
});
