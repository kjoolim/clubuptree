// ClubUpTree design tokens — generated from the ClubUpTree design system tokens.json. Do not edit by hand.
// apps/mobile/src/ui/tokens.ts
// IMPLEMENTATION_GUIDE §4: warningSoft·tabLabel·shadow 추가 (T-007)
// T-210: 아이보리 & 포레스트 light 교체 · lineSoft · radius.card · sectionLabel · tabularNums

const light = {
  // 2026-12-13 디자인 리프레시(아이보리 & 포레스트) — docs/design/mockups/refresh/README.md
  bg: "#f7f5f0",
  surface: "#ffffff",
  surfaceAlt: "#f2eee5",
  ink: "#16211c",
  inkMuted: "#5f675f",
  line: "#e6e1d6",
  /** 카드 안 행 구분 (line보다 옅음) — refresh README §6 */
  lineSoft: "#efebe2",
  lineStrong: "#7a8079",
  brand: "#1f5c45",
  onBrand: "#ffffff",
  brandSoft: "#e7f1ea",
  brandText: "#1f5c45",
  accent: "#87672c",
  onAccent: "#ffffff",
  success: "#1f7a55",
  warning: "#9a3f1c",
  warningSoft: "#f8eae2",
  onWarningSoft: "#7a2f12",
  danger: "#b4372a",
  /** 골프 스코어카드 더블 이상 마크 면 (refresh README §8) */
  scoreDouble: "#5c4a2a",
} as const;

const dark = {
  bg: "#0f1512",
  surface: "#18201c",
  surfaceAlt: "#1f2a24",
  ink: "#eef3f0",
  inkMuted: "#a3b1a9",
  line: "#2c3832",
  lineSoft: "#24302a",
  lineStrong: "#66766d",
  brand: "#4cc38a",
  onBrand: "#0f1512",
  brandSoft: "#1c3a2a",
  brandText: "#6fd3a1",
  accent: "#f5c044",
  onAccent: "#16211c",
  success: "#57c47a",
  warning: "#f0a04b",
  warningSoft: "#3a2a12",
  onWarningSoft: "#f5c044",
  danger: "#ff7a7a",
  scoreDouble: "#c4a574",
} as const;

export const colors = { light, dark };
export type ColorName = keyof typeof light;

/**
 * 외부 로그인 버튼 색 — 각 회사 디자인 가이드 값 그대로라 테마와 상관없이 고정 (T-010c)
 * 카카오: 로그인 버튼 가이드(컨테이너 #FEE500, 심볼 #000000, 레이블 #000000 85%, 모서리 12)
 * Google: Sign in with Google 브랜딩 가이드 라이트(배경 #FFFFFF, 테두리 #747775, 글자 #1F1F1F, pill)
 */
export const partner = {
  kakao: { container: "#FEE500", symbol: "#000000", label: "rgba(0, 0, 0, 0.85)", radius: 12 },
  google: { container: "#FFFFFF", stroke: "#747775", label: "#1F1F1F" },
} as const;

/**
 * 클럽 색 5종 — 목업 HomeEdit 스와치. 상단 바·커버 띠·엠블럼에만 쓴다 (IMPLEMENTATION_GUIDE {{clubColor}}, T-007c)
 * green은 리프레시 brand와 맞춤
 */
export const clubColors = [
  { key: "green", hex: "#1f5c45" },
  { key: "blue", hex: "#1f5f8b" },
  { key: "purple", hex: "#7a3e9d" },
  { key: "orange", hex: "#b4472b" },
  { key: "ink", hex: "#3d4a44" },
] as const;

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
  tabBar: 64,
  /** 조편성 티타임 표 시간 칸 (HH:mm tabular-nums, T-055x) */
  teeTimeCol: 84,
} as const;

export const radius = {
  sm: 8,
  md: 14,
  /** 일반 카드 (리프레시). 주인공 카드는 lg */
  card: 18,
  lg: 24,
  pill: 999,
} as const;

export const fontFamily = {
  regular: "Pretendard-Regular",
  semibold: "Pretendard-SemiBold",
  bold: "Pretendard-Bold",
} as const;

export const text = {
  score: { fontFamily: fontFamily.bold, fontSize: 48, lineHeight: 52, letterSpacing: -0.5 },
  display: { fontFamily: fontFamily.bold, fontSize: 30, lineHeight: 38, letterSpacing: -0.3 },
  title: { fontFamily: fontFamily.bold, fontSize: 22, lineHeight: 30 },
  heading: { fontFamily: fontFamily.semibold, fontSize: 19, lineHeight: 26 },
  body: { fontFamily: fontFamily.regular, fontSize: 17, lineHeight: 26 },
  bodyStrong: { fontFamily: fontFamily.semibold, fontSize: 17, lineHeight: 26 },
  label: { fontFamily: fontFamily.semibold, fontSize: 16, lineHeight: 22 },
  caption: { fontFamily: fontFamily.regular, fontSize: 14, lineHeight: 20 },
  /** 하단 탭 라벨 전용 (IMPLEMENTATION_GUIDE §4.2) */
  tabLabel: { fontFamily: fontFamily.regular, fontSize: 13, lineHeight: 16 },
  /** 섹션 라벨 (리프레시): 12px · 자간 0.14em */
  sectionLabel: {
    fontFamily: fontFamily.semibold,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 1.68,
  },
} as const;

/** 점수·순위·참석 수 등 고정폭 숫자 (Pretendard tabular-nums) */
export const tabularNums = { fontVariant: ["tabular-nums"] as const };

/** RN shadow props (웹은 boxShadow 문자열로도 쓸 수 있음) */
export const shadow = {
  card: {
    light: {
      shadowColor: "#16211c",
      shadowOpacity: 0.06,
      shadowRadius: 8,
      shadowOffset: { width: 0, height: 2 },
      elevation: 2,
    },
    dark: {
      shadowColor: "#000000",
      shadowOpacity: 0,
      shadowRadius: 0,
      shadowOffset: { width: 0, height: 0 },
      elevation: 0,
    },
  },
  float: {
    light: {
      // 리프레시: 주인공 카드 1개에만 약한 float
      shadowColor: "#16211c",
      shadowOpacity: 0.12,
      shadowRadius: 20,
      shadowOffset: { width: 0, height: 8 },
      elevation: 6,
    },
    dark: {
      shadowColor: "#000000",
      shadowOpacity: 0.5,
      shadowRadius: 24,
      shadowOffset: { width: 0, height: 8 },
      elevation: 8,
    },
  },
} as const;
