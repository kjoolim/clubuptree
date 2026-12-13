import { Text, View } from 'react-native';

import { useTheme } from './theme';
import { fontFamily, tabularNums } from './tokens';

type Props = {
  label: string;
  level: number;
  progress?: number;
  /** lg: 목업 Ranking 내 순위 카드 */
  size?: 'md' | 'lg';
  /** onInk: 내 순위 ink 카드 위 (리프레시 T-212) */
  tone?: 'default' | 'onInk';
  /** 배지 글자. 기본은 레벨 숫자 (목업 Ranking 카드는 "Lv.12") */
  badgeLabel?: string;
  accessibilityLabel?: string;
};

/** 아바타 + 브라스(accent) 링 + 레벨 pill — 성장·영예에만 accent (리프레시 T-210) */
export function LevelAvatar({
  label,
  level,
  progress = 0.5,
  size: variant = 'md',
  tone = 'default',
  badgeLabel,
  accessibilityLabel,
}: Props) {
  const theme = useTheme();
  const size = variant === 'lg' ? theme.size.avatarMd + theme.space[4] : theme.size.avatarMd;
  const ring = size + theme.space[2];
  const ringWidth = variant === 'lg' ? 3 : 2;
  const onInk = tone === 'onInk';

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
          borderWidth: ringWidth,
          borderColor: theme.colors.accent,
          // progress는 링 불투명도로 남기되, 최소 대비는 유지
          opacity: 0.55 + progress * 0.45,
        }}
      />
      <View
        style={{
          width: size,
          height: size,
          borderRadius: theme.radius.pill,
          backgroundColor: onInk ? theme.colors.brand : theme.colors.brandSoft,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text
          style={{
            ...(variant === 'lg' ? theme.text.bodyStrong : theme.text.caption),
            color: onInk ? theme.colors.onBrand : theme.colors.brandText,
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
          borderWidth: 1.5,
          borderColor: onInk ? theme.colors.ink : theme.colors.bg,
        }}
      >
        <Text
          style={{
            ...theme.text.tabLabel,
            fontFamily: fontFamily.bold,
            color: theme.colors.onAccent,
            ...tabularNums,
          }}
        >
          {badgeLabel ?? level}
        </Text>
      </View>
    </View>
  );
}
