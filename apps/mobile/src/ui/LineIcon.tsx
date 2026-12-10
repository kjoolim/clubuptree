import { View, type ViewStyle } from 'react-native';

import { useTheme } from './theme';

export type LineIconName = 'calendar' | 'pin' | 'clock' | 'person' | 'share' | 'check' | 'chevronLeft';

const STROKE = 2;

/**
 * 목업(EventDetail 등)의 선 아이콘을 View로 그린다. 아이콘 라이브러리 없이 장식용이라 읽지 않는다.
 * 크기는 본문 한 줄 높이에 맞춘 space[6].
 */
export function LineIcon({ name, color }: { name: LineIconName; color: string }) {
  const theme = useTheme();
  const box = theme.space[6];
  const abs = (style: ViewStyle): ViewStyle => ({ position: 'absolute', ...style });
  const ring = (size: number, style: ViewStyle = {}): ViewStyle =>
    abs({
      width: size,
      height: size,
      borderRadius: theme.radius.pill,
      borderWidth: STROKE,
      borderColor: color,
      ...style,
    });
  const bar = (style: ViewStyle): ViewStyle => abs({ backgroundColor: color, borderRadius: STROKE, ...style });

  let parts: ViewStyle[] = [];
  if (name === 'calendar') {
    parts = [
      abs({ left: 3, top: 5, width: 18, height: 16, borderRadius: 3, borderWidth: STROKE, borderColor: color }),
      bar({ left: 3, top: 10, width: 18, height: STROKE }),
      bar({ left: 7, top: 2, width: STROKE, height: 5 }),
      bar({ left: 15, top: 2, width: STROKE, height: 5 }),
    ];
  } else if (name === 'pin') {
    parts = [
      abs({
        left: 5,
        top: 2,
        width: 14,
        height: 14,
        borderTopLeftRadius: theme.radius.pill,
        borderTopRightRadius: theme.radius.pill,
        borderBottomLeftRadius: theme.radius.pill,
        borderWidth: STROKE,
        borderColor: color,
        transform: [{ rotate: '45deg' }],
      }),
      ring(5, { left: 9.5, top: 6.5 }),
    ];
  } else if (name === 'clock') {
    parts = [
      ring(18, { left: 3, top: 3 }),
      bar({ left: 11, top: 7, width: STROKE, height: 6 }),
      bar({ left: 11, top: 11, width: 5, height: STROKE }),
    ];
  } else if (name === 'person') {
    parts = [
      ring(8, { left: 6, top: 3 }),
      abs({
        left: 3,
        top: 13,
        width: 14,
        height: 9,
        borderTopLeftRadius: theme.radius.pill,
        borderTopRightRadius: theme.radius.pill,
        borderWidth: STROKE,
        borderBottomWidth: 0,
        borderColor: color,
      }),
    ];
  } else if (name === 'chevronLeft') {
    parts = [
      abs({
        left: 9,
        top: 7,
        width: 10,
        height: 10,
        borderLeftWidth: STROKE,
        borderBottomWidth: STROKE,
        borderColor: color,
        transform: [{ rotate: '45deg' }],
      }),
    ];
  } else if (name === 'share') {
    parts = [
      ring(7, { left: 14, top: 2 }),
      ring(7, { left: 2, top: 8.5 }),
      ring(7, { left: 14, top: 15 }),
      bar({ left: 8, top: 8, width: 7.5, height: STROKE, transform: [{ rotate: '-30deg' }] }),
      bar({ left: 8, top: 14, width: 7.5, height: STROKE, transform: [{ rotate: '30deg' }] }),
    ];
  } else {
    parts = [
      abs({
        left: 8,
        top: 3,
        width: 7,
        height: 13,
        borderRightWidth: STROKE + 0.5,
        borderBottomWidth: STROKE + 0.5,
        borderColor: color,
        transform: [{ rotate: '45deg' }],
      }),
    ];
  }

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width: box, height: box }}
    >
      {parts.map((style, i) => (
        <View key={i} style={style} />
      ))}
    </View>
  );
}
