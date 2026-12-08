import { Pressable, Text, View } from 'react-native';

import { useTheme } from './theme';

type Props = {
  title: string;
  subtitle?: string;
  value?: string;
  onPress?: () => void;
  accessibilityLabel?: string;
};

export function ListRow({ title, subtitle, value, onPress, accessibilityLabel }: Props) {
  const theme = useTheme();
  const label = accessibilityLabel ?? [title, subtitle, value].filter(Boolean).join(', ');

  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityLabel={label}
      onPress={onPress}
      style={{
        minHeight: 52,
        paddingVertical: theme.space[3],
        paddingHorizontal: theme.space[4],
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        borderBottomWidth: 1,
        borderBottomColor: theme.colors.line,
        backgroundColor: theme.colors.surface,
      }}
    >
      <View style={{ flex: 1, paddingRight: theme.space[3] }}>
        <Text style={{ ...theme.text.bodyStrong, color: theme.colors.ink }}>{title}</Text>
        {subtitle ? (
          <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>{subtitle}</Text>
        ) : null}
      </View>
      {value ? (
        <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>{value}</Text>
      ) : null}
    </Pressable>
  );
}
