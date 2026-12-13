import { Text } from "react-native";

import { useTheme } from "./theme";

type Props = {
  children: string;
  /** brand 면 위 등 — 기본은 inkMuted / lineStrong 톤. accent=브라스(일정 유형) */
  tone?: "muted" | "onBrand" | "strong" | "accent";
  accessibilityLabel?: string;
  /** false면 대문자 변환 안 함 (한글 유형 라벨) */
  uppercase?: boolean;
};

/**
 * 리프레시 섹션 라벨 (T-210): 12px · 자간 0.14em · 카드 제목 대신
 * 예: NEXT ROUND, 2026 시즌 · 필드 핸디
 */
export function SectionLabel({
  children,
  tone = "muted",
  accessibilityLabel,
  uppercase = true,
}: Props) {
  const theme = useTheme();
  const color =
    tone === "onBrand"
      ? theme.colors.brandSoft
      : tone === "strong"
        ? theme.colors.lineStrong
        : tone === "accent"
          ? theme.colors.accent
          : theme.colors.inkMuted;

  return (
    <Text
      accessibilityRole="header"
      accessibilityLabel={accessibilityLabel ?? children}
      style={{
        ...theme.text.sectionLabel,
        color,
        textTransform: uppercase ? "uppercase" : "none",
      }}
    >
      {children}
    </Text>
  );
}
