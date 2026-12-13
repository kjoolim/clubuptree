import { useEffect } from 'react';
import { Text, View } from 'react-native';

import { useTheme } from '../../ui/theme';
import { fontFamily } from '../../ui/tokens';
import type { LiveQrViewfinderProps } from './LiveQrViewfinder.types';

/** 네이티브 실시간 스캔은 T-101(expo-camera). 지금은 붙여넣기 UI로 이어간다. */
export function LiveQrViewfinder({ onError, accessibilityLabel }: LiveQrViewfinderProps) {
  const theme = useTheme();

  useEffect(() => {
    onError?.('unavailable');
  }, [onError]);

  return (
    <View
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}
      style={{
        minHeight: theme.space[8] * 10,
        borderRadius: theme.radius.md,
        backgroundColor: theme.colors.surface,
        alignItems: 'center',
        justifyContent: 'center',
        padding: theme.space[4],
      }}
    >
      <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>…</Text>
    </View>
  );
}
