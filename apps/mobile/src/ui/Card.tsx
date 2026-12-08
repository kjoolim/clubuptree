import type { ReactNode } from 'react';
import { View } from 'react-native';

import { useTheme } from './theme';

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
        borderWidth: dashed ? 1 : emphasized ? 0 : 1,
        borderColor: theme.colors.line,
        borderStyle: dashed ? 'dashed' : 'solid',
        shadowColor: theme.colors.ink,
        shadowOpacity: emphasized && theme.scheme === 'light' ? 0.08 : 0,
        shadowRadius: emphasized ? 8 : 0,
        shadowOffset: { width: 0, height: 2 },
      }}
    >
      {children}
    </View>
  );
}
