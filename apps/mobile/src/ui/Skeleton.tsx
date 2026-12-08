import { View } from 'react-native';

import { useTheme } from './theme';

type Props = {
  height?: number;
  width?: number | `${number}%`;
  accessibilityLabel?: string;
};

export function Skeleton({ height = 16, width = '100%', accessibilityLabel = 'loading' }: Props) {
  const theme = useTheme();

  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ busy: true }}
      style={{
        height,
        width,
        borderRadius: theme.radius.sm,
        backgroundColor: theme.colors.surfaceAlt,
      }}
    />
  );
}
