import { Text, View } from "react-native";

import { useTheme } from "./theme";

export type BadgeVariant = "brand-soft" | "neutral" | "warning-soft" | "level";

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
          : theme.colors.surfaceAlt;
  const color =
    variant === "level"
      ? theme.colors.onAccent
      : variant === "warning-soft"
        ? theme.colors.onWarningSoft
        : variant === "brand-soft"
          ? theme.colors.brandText
          : theme.colors.inkMuted;

  return (
    <View
      accessibilityRole="text"
      accessibilityLabel={label}
      style={{
        alignSelf: "flex-start",
        paddingHorizontal: theme.space[2],
        paddingVertical: theme.space[1],
        borderRadius: variant === "level" ? theme.radius.pill : theme.radius.sm,
        backgroundColor: bg,
      }}
    >
      <Text style={{ ...theme.text.caption, color }}>{label}</Text>
    </View>
  );
}
