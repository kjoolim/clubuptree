import { Pressable, Text } from 'react-native';

import { ariaPressed } from './ariaPressed';
import { useTheme } from './theme';

type Props = {
  label: string;
  selected?: boolean;
  dashed?: boolean;
  onPress?: () => void;
  accessibilityLabel?: string;
};

export function Chip({
  label,
  selected = false,
  dashed = false,
  onPress,
  accessibilityLabel,
}: Props) {
  const theme = useTheme();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected }}
      {...ariaPressed(selected)}
      onPress={onPress}
      style={{
        minHeight: theme.size.touchMin,
        paddingHorizontal: theme.space[3],
        justifyContent: 'center',
        borderRadius: theme.radius.pill,
        borderWidth: 1,
        borderStyle: dashed ? 'dashed' : 'solid',
        borderColor: selected ? theme.colors.brand : theme.colors.lineStrong,
        backgroundColor: selected ? theme.colors.brandSoft : theme.colors.surface,
      }}
    >
      <Text
        style={{
          ...theme.text.caption,
          color: selected ? theme.colors.brandText : theme.colors.ink,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}
