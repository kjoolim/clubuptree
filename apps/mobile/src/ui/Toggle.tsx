import { Pressable, View } from 'react-native';

import { useTheme } from './theme';

type Props = {
  value: boolean;
  onValueChange: (next: boolean) => void;
  accessibilityLabel: string;
  disabled?: boolean;
};

export function Toggle({ value, onValueChange, accessibilityLabel, disabled = false }: Props) {
  const theme = useTheme();

  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked: value, disabled }}
      aria-checked={value}
      disabled={disabled}
      onPress={() => {
        if (disabled) return;
        onValueChange(!value);
      }}
      style={{
        width: 52,
        height: theme.size.touchMin,
        justifyContent: 'center',
        opacity: disabled ? 0.45 : 1,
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
