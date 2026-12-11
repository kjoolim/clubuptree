import QRCode from 'react-native-qrcode-svg';
import { View } from 'react-native';

import { useTheme } from '../../../ui/theme';

type Props = {
  value: string;
  accessibilityLabel: string;
};

/** SCR-404 QR 표시 — 서명 토큰을 QR 이미지로 (T-022a, FR-A09) */
export function AttendanceQrCode({ value, accessibilityLabel }: Props) {
  const theme = useTheme();
  // 토큰 기준 약 220dp — space·radius만 써서 하드코딩 px를 피함
  const size = theme.space[8] * 6 + theme.space[4] * 2;

  return (
    <View
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}
      style={{
        alignSelf: 'center',
        alignItems: 'center',
        justifyContent: 'center',
        padding: theme.space[4],
        borderRadius: theme.radius.md,
        backgroundColor: theme.colors.surface,
        minHeight: size + theme.space[8],
        minWidth: size + theme.space[8],
      }}
    >
      <QRCode
        value={value}
        size={size}
        color={theme.colors.ink}
        backgroundColor={theme.colors.surface}
        ecl="M"
      />
    </View>
  );
}
