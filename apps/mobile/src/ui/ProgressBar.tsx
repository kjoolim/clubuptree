import { View } from 'react-native';

import { useTheme } from './theme';

/** accent: XP·레벨 진행 (브라스). 화면의 브랜드 주행동과 겹치지 않게 */
export type ProgressTone = 'brand' | 'warning' | 'danger' | 'accent';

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
        : tone === 'accent'
          ? theme.colors.accent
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
