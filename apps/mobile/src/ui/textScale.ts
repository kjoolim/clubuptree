import { text as baseText } from './tokens';

/** 큰 글자 배율 (UX-05, TC-NF-A-02: 1.3배 이상) — T-092 */
export const TEXT_SCALE_LARGE = 1.3;

export type TextSizePref = 'normal' | 'large';

type TextToken = {
  fontFamily: string;
  fontSize: number;
  lineHeight: number;
  letterSpacing?: number;
};

export type ScaledTextTokens = { [K in keyof typeof baseText]: TextToken };

function scaleOne(style: TextToken, scale: number): TextToken {
  const next: TextToken = {
    fontFamily: style.fontFamily,
    fontSize: Math.round(style.fontSize * scale),
    lineHeight: Math.round(style.lineHeight * scale),
  };
  if (typeof style.letterSpacing === 'number') {
    next.letterSpacing = Number((style.letterSpacing * scale).toFixed(2));
  }
  return next;
}

/** 토큰 글자 세트를 배율로 키운다. scale===1이면 원본을 그대로 반환 */
export function scaleTextTokens(scale: number): ScaledTextTokens {
  if (scale === 1) return baseText as ScaledTextTokens;
  return {
    score: scaleOne(baseText.score, scale),
    display: scaleOne(baseText.display, scale),
    title: scaleOne(baseText.title, scale),
    heading: scaleOne(baseText.heading, scale),
    body: scaleOne(baseText.body, scale),
    bodyStrong: scaleOne(baseText.bodyStrong, scale),
    label: scaleOne(baseText.label, scale),
    caption: scaleOne(baseText.caption, scale),
    tabLabel: scaleOne(baseText.tabLabel, scale),
    sectionLabel: scaleOne(baseText.sectionLabel, scale),
  };
}

/**
 * 앱 '큰 글자' 설정 배율.
 * OS/브라우저 글자 확대는 RN Text `allowFontScaling`(기본 true)에 맡긴다.
 * 토큰에 시스템 배율을 또 곱하면 이중 적용된다.
 */
export function resolveTextScale(textSize: TextSizePref): number {
  return textSize === 'large' ? TEXT_SCALE_LARGE : 1;
}

/** 하드코딩 px를 현재 글자 배율로 키운다 (목업 전용 크기 보정, T-092) */
export function scalePx(px: number, scale: number): number {
  return Math.round(px * scale);
}
