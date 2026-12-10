import { Text, View } from 'react-native';

import { useTheme } from './theme';

/** 안내 아이콘 (원 안의 i) — 목업 JokguInput 규칙 안내의 info 아이콘. 장식이라 읽지 않는다 */
export function InfoIcon({ color }: { color: string }) {
  const theme = useTheme();
  const box = theme.text.caption.lineHeight;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width: box,
        height: box,
        marginTop: (theme.text.body.lineHeight - box) / 2,
        borderRadius: theme.radius.pill,
        borderWidth: 2,
        borderColor: color,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text
        style={{
          ...theme.text.caption,
          fontFamily: theme.text.label.fontFamily,
          lineHeight: box - 4,
          color,
        }}
      >
        i
      </Text>
    </View>
  );
}
