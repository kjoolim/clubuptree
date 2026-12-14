import { Pressable, Text, View } from 'react-native';

import { useTheme } from './theme';

type Props = {
  title: string;
  subtitle?: string;
  value?: string;
  onPress?: () => void;
  accessibilityLabel?: string;
  /** 취소된 일정처럼 줄을 긋는다 (FR-A32 ④) */
  struck?: boolean;
  /** 마지막 행이면 구분선 숨김 */
  last?: boolean;
};

export function ListRow({
  title,
  subtitle,
  value,
  onPress,
  accessibilityLabel,
  struck = false,
  last = false,
}: Props) {
  const theme = useTheme();
  const label = accessibilityLabel ?? [title, subtitle, value].filter(Boolean).join(', ');

  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityLabel={label}
      onPress={onPress}
      style={{
        minHeight: Math.max(52, theme.size.touchMin),
        paddingVertical: theme.space[3],
        paddingHorizontal: theme.space[4],
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        borderBottomWidth: last ? 0 : 1,
        borderBottomColor: theme.colors.lineSoft,
        backgroundColor: theme.colors.surface,
      }}
    >
      <View style={{ flex: 1, minWidth: 0, paddingRight: theme.space[3] }}>
        <Text
          style={{
            ...theme.text.bodyStrong,
            color: struck ? theme.colors.inkMuted : theme.colors.ink,
            textDecorationLine: struck ? 'line-through' : 'none',
          }}
        >
          {title}
        </Text>
        {subtitle ? (
          <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>{subtitle}</Text>
        ) : null}
      </View>
      {value ? (
        <Text
          numberOfLines={theme.textScale > 1 ? 2 : 1}
          style={{
            ...theme.text.body,
            color: theme.colors.inkMuted,
            flexShrink: 1,
            maxWidth: '42%',
            textAlign: 'right',
          }}
        >
          {value}
        </Text>
      ) : null}
    </Pressable>
  );
}
