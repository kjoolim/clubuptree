import { Text, View } from "react-native";

import { useTheme } from "./theme";

/** accent-outline: 브라스 배지 테두리 (리프레시 홈 공지) */
export type BadgeVariant =
  | "brand-soft"
  | "neutral"
  | "warning-soft"
  | "level"
  | "accent-outline";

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
            : theme.colors.surfaceAlt;
  const color =
    variant === "level"
      ? theme.colors.onAccent
      : variant === "warning-soft"
        ? theme.colors.onWarningSoft
        : variant === "brand-soft"
          ? theme.colors.brandText
          : variant === "accent-outline"
            ? theme.colors.accent
            : theme.colors.inkMuted;

  return (
    <View
      accessibilityRole="text"
      accessibilityLabel={label}
      style={{
        alignSelf: "flex-start",
        paddingHorizontal: theme.space[2],
        paddingVertical: theme.space[1] / 2,
        borderRadius: variant === "level" ? theme.radius.pill : theme.radius.sm - 2,
        backgroundColor: bg,
        borderWidth: variant === "accent-outline" ? 1 : 0,
        borderColor: theme.colors.accent,
      }}
    >
      <Text
        style={{
          ...(variant === "accent-outline"
            ? { ...theme.text.sectionLabel, letterSpacing: 0, fontSize: 11, lineHeight: 14 }
            : theme.text.caption),
          color,
          fontFamily: theme.text.label.fontFamily,
        }}
      >
        {label}
      </Text>
    </View>
  );
}
