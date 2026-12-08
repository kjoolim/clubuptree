import { Text, View } from 'react-native';

import { useTheme } from './theme';

type Props = {
  label: string;
  level: number;
  progress?: number;
  accessibilityLabel?: string;
};

export function LevelAvatar({ label, level, progress = 0.5, accessibilityLabel }: Props) {
  const theme = useTheme();
  const size = theme.size.avatarMd;

  return (
    <View
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel ?? `${label}, level ${level}`}
      style={{ width: size + 8, height: size + 8, alignItems: 'center', justifyContent: 'center' }}
    >
      <View
        style={{
          position: 'absolute',
          width: size + 8,
          height: size + 8,
          borderRadius: theme.radius.pill,
          borderWidth: 2,
          borderColor: theme.colors.accent,
          opacity: 0.35 + progress * 0.65,
        }}
      />
      <View
        style={{
          width: size,
          height: size,
          borderRadius: theme.radius.pill,
          backgroundColor: theme.colors.brandSoft,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text style={{ ...theme.text.caption, color: theme.colors.brandText }}>{label}</Text>
      </View>
      <View
        style={{
          position: 'absolute',
          right: 0,
          bottom: 0,
          paddingHorizontal: theme.space[1],
          borderRadius: theme.radius.pill,
          backgroundColor: theme.colors.accent,
        }}
      >
        <Text style={{ ...theme.text.caption, fontSize: 10, color: theme.colors.onAccent }}>
          {level}
        </Text>
      </View>
    </View>
  );
}
