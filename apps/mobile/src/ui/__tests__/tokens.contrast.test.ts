import { colors } from '../tokens';

/** sRGB 채널 0–1 → 선형 */
function linearize(channel: number): number {
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}

function parseHex(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = Number.parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** WCAG 2.x 상대 휘도 */
function relativeLuminance(hex: string): number {
  const [r, g, b] = parseHex(hex);
  const R = linearize(r / 255);
  const G = linearize(g / 255);
  const B = linearize(b / 255);
  return 0.2126 * R + 0.7152 * G + 0.0722 * B;
}

function contrastRatio(fg: string, bg: string): number {
  const L1 = relativeLuminance(fg);
  const L2 = relativeLuminance(bg);
  const lighter = Math.max(L1, L2);
  const darker = Math.min(L1, L2);
  return (lighter + 0.05) / (darker + 0.05);
}

describe('토큰 대비 (T-210, WCAG 글자 4.5:1 · 컨트롤 3:1)', () => {
  const light = colors.light;

  it.each([
    ['ink on bg', light.ink, light.bg],
    ['ink on surface', light.ink, light.surface],
    ['inkMuted on bg', light.inkMuted, light.bg],
    ['inkMuted on surface', light.inkMuted, light.surface],
    ['brandText on brandSoft', light.brandText, light.brandSoft],
    ['onBrand on brand', light.onBrand, light.brand],
    ['onAccent on accent', light.onAccent, light.accent],
    ['onWarningSoft on warningSoft', light.onWarningSoft, light.warningSoft],
    ['brand on bg (본문급)', light.brand, light.bg],
  ] as const)('%s ≥ 4.5:1', (_name, fg, bg) => {
    expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });

  it.each([
    ['lineStrong on surface (컨트롤 테두리)', light.lineStrong, light.surface],
    ['lineStrong on bg', light.lineStrong, light.bg],
  ] as const)('%s ≥ 3:1', (_name, fg, bg) => {
    expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(3);
  });

  it('line·lineSoft 헤어라인은 장식용이라 3:1을 요구하지 않는다', () => {
    // 가시성만 확인 (완전 동일색이 아님)
    expect(contrastRatio(light.line, light.surface)).toBeGreaterThan(1.1);
    expect(contrastRatio(light.lineSoft, light.surface)).toBeGreaterThan(1.05);
  });

  it('accent 흰 글자는 5:1 이상 (리프레시 README 5.24:1)', () => {
    expect(contrastRatio(light.onAccent, light.accent)).toBeGreaterThanOrEqual(5);
  });

  it('스코어카드 더블 마크 흰 숫자는 4.5:1 이상', () => {
    expect(contrastRatio('#ffffff', light.scoreDouble)).toBeGreaterThanOrEqual(4.5);
  });

  it('다크 본문·브랜드도 4.5:1을 유지한다', () => {
    const dark = colors.dark;
    expect(contrastRatio(dark.ink, dark.bg)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(dark.onBrand, dark.brand)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(dark.brandText, dark.brandSoft)).toBeGreaterThanOrEqual(4.5);
  });
});
