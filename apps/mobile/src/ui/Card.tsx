import type { ReactNode } from "react";
import { View } from "react-native";

import { useTheme } from "./theme";

type Props = {
  children: ReactNode;
  /** 화면 주인공 카드 1개 — lg 반경 + 약한 float 그림자 (리프레시) */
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
        borderRadius: emphasized ? theme.radius.lg : theme.radius.card,
        padding: theme.space[4],
        borderWidth: 1,
        borderColor: theme.colors.line,
        borderStyle: dashed ? "dashed" : "solid",
        // 일반 카드는 헤어라인만. 그림자는 주인공(emphasized)에만 float
        ...(emphasized ? theme.shadow.float : null),
      }}
    >
      {children}
    </View>
  );
}
