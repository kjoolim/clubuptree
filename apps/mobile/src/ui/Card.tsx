import type { ReactNode } from "react";
import { View } from "react-native";

import { useTheme } from "./theme";

type Props = {
  children: ReactNode;
  emphasized?: boolean;
  dashed?: boolean;
  accessibilityLabel?: string;
};

export function Card({ children, emphasized = false, dashed = false, accessibilityLabel }: Props) {
  const theme = useTheme();

  return (
    <View
      accessibilityRole="summary"
      accessibilityLabel={accessibilityLabel}
      style={{
        backgroundColor: theme.colors.surface,
        borderRadius: theme.radius.md,
        padding: theme.space[4],
        borderWidth: dashed ? 1 : 1,
        borderColor: theme.colors.line,
        borderStyle: dashed ? "dashed" : "solid",
        ...(emphasized ? theme.shadow.card : null),
      }}
    >
      {children}
    </View>
  );
}
