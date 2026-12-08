import { Pressable, View } from 'react-native';

import { useTheme } from './theme';

type Props = {
  value: boolean;
  onValueChange: (next: boolean) => void;
  accessibilityLabel: string;
};

export function Toggle({ value, onValueChange, accessibilityLabel }: Props) {
  const theme = useTheme();

  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked: value }}
      onPress={() => onValueChange(!value)}
      style={{
        width: 52,
        height: theme.size.touchMin,
        justifyContent: 'center',
      }}
    >
      <View
        style={{
          height: 28,
          borderRadius: theme.radius.pill,
          backgroundColor: value ? theme.colors.brand : theme.colors.lineStrong,
          justifyContent: 'center',
          paddingHorizontal: 2,
        }}
      >
        <View
          style={{
            width: 24,
            height: 24,
            borderRadius: theme.radius.pill,
            backgroundColor: theme.colors.surface,
            alignSelf: value ? 'flex-end' : 'flex-start',
          }}
        />
      </View>
    </Pressable>
  );
}
