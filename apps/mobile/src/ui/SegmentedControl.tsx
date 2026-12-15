import { Pressable, Text, View } from 'react-native';

import { useTheme } from './theme';

type Option = { value: string; label: string };

type Props = {
  options: Option[];
  value: string;
  onChange: (value: string) => void;
  accessibilityLabel?: string;
  disabled?: boolean;
};

export function SegmentedControl({ options, value, onChange, accessibilityLabel, disabled = false }: Props) {
  const theme = useTheme();

  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={accessibilityLabel}
      accessible={accessibilityLabel ? true : undefined}
      style={{
        flexDirection: 'row',
        padding: theme.space[1] / 2 + 1,
        borderRadius: theme.radius.sm + theme.space[1],
        backgroundColor: theme.colors.surfaceAlt,
        opacity: disabled ? 0.45 : 1,
      }}
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="tab"
            accessibilityLabel={option.label}
            accessibilityState={disabled ? { selected, disabled } : { selected }}
            disabled={disabled || undefined}
            aria-selected={selected}
            onPress={() => onChange(option.value)}
            style={{
              flex: 1,
              // UX-05: 탭 영역 최소 48dp (T-092)
              minHeight: theme.size.touchMin,
              paddingHorizontal: theme.space[1],
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: theme.radius.sm + 2,
              backgroundColor: selected ? theme.colors.surface : 'transparent',
              ...(selected ? theme.shadow.card : null),
            }}
          >
            <Text
              numberOfLines={theme.textScale > 1 ? 2 : 1}
              style={{
                ...theme.text.label,
                textAlign: 'center',
                color: selected ? theme.colors.ink : theme.colors.inkMuted,
              }}
            >
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
