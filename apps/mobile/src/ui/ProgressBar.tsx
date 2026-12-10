import { View } from 'react-native';

import { useTheme } from './theme';

export type ProgressTone = 'brand' | 'warning' | 'danger';

type Props = {
  value: number;
  tone?: ProgressTone;
  accessibilityLabel?: string;
};

export function ProgressBar({ value, tone = 'brand', accessibilityLabel }: Props) {
  const theme = useTheme();
  const clamped = Math.max(0, Math.min(1, value));
  const fill =
    tone === 'danger'
      ? theme.colors.danger
      : tone === 'warning'
        ? theme.colors.warning
        : theme.colors.brand;

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(clamped * 100) }}
      style={{
        height: 8,
        borderRadius: theme.radius.pill,
        backgroundColor: theme.colors.surfaceAlt,
        overflow: 'hidden',
      }}
    >
      <View
        style={{
          width: `${clamped * 100}%`,
          height: '100%',
          backgroundColor: fill,
        }}
      />
    </View>
  );
}
