import { Text, View } from 'react-native';

import { useTheme } from './theme';
import { fontFamily } from './tokens';

type Props = {
  label: string;
  level: number;
  progress?: number;
  /** lg: 목업 Ranking 내 순위 카드 */
  size?: 'md' | 'lg';
  /** 배지 글자. 기본은 레벨 숫자 (목업 Ranking 카드는 "Lv.12") */
  badgeLabel?: string;
  accessibilityLabel?: string;
};

export function LevelAvatar({
  label,
  level,
  progress = 0.5,
  size: variant = 'md',
  badgeLabel,
  accessibilityLabel,
}: Props) {
  const theme = useTheme();
  const size = variant === 'lg' ? theme.size.avatarMd + theme.space[4] : theme.size.avatarMd;
  const ring = size + theme.space[2];

  return (
    <View
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel ?? `${label}, level ${level}`}
      style={{ width: ring, height: ring, alignItems: 'center', justifyContent: 'center' }}
    >
      <View
        style={{
          position: 'absolute',
          width: ring,
          height: ring,
          borderRadius: theme.radius.pill,
          borderWidth: variant === 'lg' ? theme.space[1] : 2,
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
        <Text
          style={{
            ...(variant === 'lg' ? theme.text.bodyStrong : theme.text.caption),
            color: theme.colors.brandText,
          }}
        >
          {label}
        </Text>
      </View>
      <View
        style={{
          position: 'absolute',
          ...(variant === 'lg' ? { bottom: 0, alignSelf: 'center' } : { right: 0, bottom: 0 }),
          paddingHorizontal: theme.space[1],
          borderRadius: theme.radius.pill,
          backgroundColor: theme.colors.accent,
        }}
      >
        <Text style={{ ...theme.text.tabLabel, fontFamily: fontFamily.bold, color: theme.colors.onAccent }}>
          {badgeLabel ?? level}
        </Text>
      </View>
    </View>
  );
}
