import { Text, View } from "react-native";

import { useTheme } from "./theme";

/** accent-outline: 브라스 배지 테두리 (리프레시 홈 공지 T-211) */
/** accent-soft: 가입 신청 등 브라스 소프트 (리프레시 클럽 선택 T-212) */
export type BadgeVariant =
  | "brand-soft"
  | "neutral"
  | "warning-soft"
  | "level"
  | "accent-outline"
  | "accent-soft";

type Props = {
  label: string;
  variant?: BadgeVariant;
};

export function Badge({ label, variant = "neutral" }: Props) {
  const theme = useTheme();
  const bg =
    variant === "brand-soft"
      ? theme.colors.brandSoft
      : variant === "warning-soft"
        ? theme.colors.warningSoft
        : variant === "level"
          ? theme.colors.accent
          : variant === "accent-outline"
            ? "transparent"
            : variant === "accent-soft"
              ? theme.colors.surfaceAlt
              : theme.colors.surfaceAlt;
  const color =
    variant === "level"
      ? theme.colors.onAccent
      : variant === "warning-soft"
        ? theme.colors.onWarningSoft
        : variant === "brand-soft"
          ? theme.colors.brandText
          : variant === "accent-outline" || variant === "accent-soft"
            ? theme.colors.accent
            : theme.colors.inkMuted;
  const pill =
    variant === "level" ||
    variant === "brand-soft" ||
    variant === "warning-soft" ||
    variant === "accent-soft";

  return (
    <View
      accessibilityRole="text"
      accessibilityLabel={label}
      style={{
        alignSelf: "flex-start",
        paddingHorizontal: theme.space[2],
        paddingVertical: theme.space[1] / 2,
        borderRadius: pill
          ? theme.radius.pill
          : variant === "accent-outline"
            ? theme.radius.sm - 2
            : theme.radius.sm,
        backgroundColor: bg,
        borderWidth: variant === "accent-outline" ? 1 : 0,
        borderColor: theme.colors.accent,
      }}
    >
      <Text
        style={{
          ...(variant === "accent-outline"
            ? { ...theme.text.sectionLabel, letterSpacing: 0, fontSize: 11, lineHeight: 14 }
            : theme.text.tabLabel),
          color,
          fontFamily: theme.text.label.fontFamily,
        }}
      >
        {label}
      </Text>
    </View>
  );
}
