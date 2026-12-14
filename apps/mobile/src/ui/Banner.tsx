import { Text, View } from 'react-native';

import { InfoIcon } from './InfoIcon';
import { useTheme } from './theme';

export type BannerTone = 'info' | 'warning' | 'danger';

type Props = {
  message: string;
  tone?: BannerTone;
  /** false면 부모 Pressable 등이 접근성 라벨을 맡는다 */
  accessible?: boolean;
};

export function Banner({ message, tone = 'info', accessible = true }: Props) {
  const theme = useTheme();
  const bg =
    tone === 'danger'
      ? theme.colors.danger
      : tone === 'warning'
        ? theme.colors.accent
        : theme.colors.surfaceAlt;
  const color =
    tone === 'info' ? theme.colors.ink : tone === 'warning' ? theme.colors.onAccent : theme.colors.onBrand;

  return (
    <View
      accessible={accessible}
      accessibilityRole={accessible ? 'text' : undefined}
      accessibilityLabel={accessible ? message : undefined}
      importantForAccessibility={accessible ? 'yes' : 'no-hide-descendants'}
      style={{
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: theme.space[2],
        padding: theme.space[3],
        borderRadius: theme.radius.md,
        backgroundColor: bg,
      }}
    >
      <InfoIcon color={tone === 'info' ? theme.colors.brandText : color} />
      <Text style={{ ...theme.text.body, color, flex: 1 }}>{message}</Text>
    </View>
  );
}
