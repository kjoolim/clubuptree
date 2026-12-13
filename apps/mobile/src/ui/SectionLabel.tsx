import { Text } from "react-native";

import { useTheme } from "./theme";

type Props = {
  children: string;
  /** brand 면 위 등 — 기본은 inkMuted / lineStrong 톤 */
  tone?: "muted" | "onBrand" | "strong";
  accessibilityLabel?: string;
};

/**
 * 리프레시 섹션 라벨 (T-210): 12px · 자간 0.14em · 카드 제목 대신
 * 예: NEXT ROUND, 2026 시즌 · 필드 핸디
 */
export function SectionLabel({ children, tone = "muted", accessibilityLabel }: Props) {
  const theme = useTheme();
  const color =
    tone === "onBrand"
      ? theme.colors.brandSoft
      : tone === "strong"
        ? theme.colors.lineStrong
        : theme.colors.inkMuted;

  return (
    <Text
      accessibilityRole="header"
      accessibilityLabel={accessibilityLabel ?? children}
      style={{
        ...theme.text.sectionLabel,
        color,
        textTransform: "uppercase",
      }}
    >
      {children}
    </Text>
  );
}
