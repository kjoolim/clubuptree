// ClubUpTree design tokens — generated from the ClubUpTree design system tokens.json. Do not edit by hand.
// apps/mobile/src/ui/tokens.ts

const light = {
  bg: '#f6f8f6',
  surface: '#ffffff',
  surfaceAlt: '#eaf2ec',
  ink: '#16211c',
  inkMuted: '#56645d',
  line: '#d5ddd8',
  lineStrong: '#7e8e85',
  brand: '#1e7a4c',
  onBrand: '#ffffff',
  brandSoft: '#ddf0e4',
  brandText: '#17663f',
  accent: '#f2b01e',
  onAccent: '#16211c',
  success: '#2e7d32',
  warning: '#a65400',
  danger: '#c62828',
} as const;

const dark = {
  bg: '#0f1512',
  surface: '#18201c',
  surfaceAlt: '#1f2a24',
  ink: '#eef3f0',
  inkMuted: '#a3b1a9',
  line: '#2c3832',
  lineStrong: '#66766d',
  brand: '#4cc38a',
  onBrand: '#0f1512',
  brandSoft: '#1c3a2a',
  brandText: '#6fd3a1',
  accent: '#f5c044',
  onAccent: '#16211c',
  success: '#57c47a',
  warning: '#f0a04b',
  danger: '#ff7a7a',
} as const;

export const colors = { light, dark };
export type ColorName = keyof typeof light;

export const space = {
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  6: 24,
  8: 32,
} as const;

export const size = {
  touchMin: 48,
  buttonLg: 56,
  avatarMd: 40,
} as const;

export const radius = {
  sm: 8,
  md: 14,
  lg: 24,
  pill: 999,
} as const;

export const fontFamily = { regular: 'Pretendard-Regular', semibold: 'Pretendard-SemiBold', bold: 'Pretendard-Bold' } as const;

export const text = {
  score: { fontFamily: fontFamily.bold, fontSize: 48, lineHeight: 52, letterSpacing: -0.5 },
  display: { fontFamily: fontFamily.bold, fontSize: 30, lineHeight: 38, letterSpacing: -0.3 },
  title: { fontFamily: fontFamily.bold, fontSize: 22, lineHeight: 30 },
  heading: { fontFamily: fontFamily.semibold, fontSize: 19, lineHeight: 26 },
  body: { fontFamily: fontFamily.regular, fontSize: 17, lineHeight: 26 },
  bodyStrong: { fontFamily: fontFamily.semibold, fontSize: 17, lineHeight: 26 },
  label: { fontFamily: fontFamily.semibold, fontSize: 16, lineHeight: 22 },
  caption: { fontFamily: fontFamily.regular, fontSize: 14, lineHeight: 20 },
} as const;
