import { Text, View } from 'react-native';

import { InfoIcon } from './InfoIcon';
import { useTheme } from './theme';

export type BannerTone = 'info' | 'warning' | 'danger';

type Props = {
  message: string;
  tone?: BannerTone;
};

export function Banner({ message, tone = 'info' }: Props) {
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
      accessibilityRole="text"
      accessibilityLabel={message}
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
