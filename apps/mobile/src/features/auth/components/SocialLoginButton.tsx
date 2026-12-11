import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { useTheme } from '../../../ui/theme';
import { partner } from '../../../ui/tokens';

type Props = {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
};

/** 카카오 공식 말풍선 심볼 (카카오 로그인 디자인 가이드) */
function KakaoSymbol({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 18 18">
      <Path
        fill={partner.kakao.symbol}
        d="M9 1.2C4.36 1.2.6 4.14.6 7.77c0 2.33 1.55 4.37 3.88 5.54l-.99 3.62c-.09.32.28.58.56.4l4.32-2.86c.21.02.42.03.63.03 4.64 0 8.4-2.94 8.4-6.57S13.64 1.2 9 1.2"
      />
    </Svg>
  );
}

/** Google 표준 컬러 G 로고 (Sign in with Google 브랜딩 가이드: 로고 색·모양 변경 금지) */
function GoogleLogo({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48">
      <Path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <Path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <Path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <Path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </Svg>
  );
}

function Base({
  label,
  onPress,
  disabled,
  loading,
  icon,
  background,
  color,
  borderColor,
  radius,
}: Props & {
  icon: ReactNode;
  background: string;
  color: string;
  borderColor?: string;
  radius: number;
}) {
  const theme = useTheme();
  const isDisabled = Boolean(disabled || loading);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: isDisabled, busy: Boolean(loading) }}
      disabled={isDisabled}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: theme.size.touchMin,
        borderRadius: radius,
        backgroundColor: background,
        borderWidth: borderColor ? 1 : 0,
        borderColor,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: theme.space[2],
        paddingHorizontal: theme.space[4],
        opacity: isDisabled ? 0.6 : pressed ? 0.85 : 1,
      })}
    >
      {loading ? (
        <ActivityIndicator color={color} />
      ) : (
        <>
          <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {icon}
          </View>
          <Text style={{ ...theme.text.label, color }}>{label}</Text>
        </>
      )}
    </Pressable>
  );
}

/** 카카오 로그인 버튼 — 카카오 디자인 가이드(컨테이너 #FEE500, 말풍선 심볼, 레이블 85% 검정) */
export function KakaoLoginButton(props: Props) {
  const theme = useTheme();
  return (
    <Base
      {...props}
      icon={<KakaoSymbol size={theme.space[4] + theme.space[1]} />}
      background={partner.kakao.container}
      color={partner.kakao.label}
      radius={partner.kakao.radius}
    />
  );
}

/** Google 로그인 버튼 — Sign in with Google 브랜딩 가이드 라이트 테마(흰 배경·#747775 테두리·컬러 G) */
export function GoogleLoginButton(props: Props) {
  const theme = useTheme();
  return (
    <Base
      {...props}
      icon={<GoogleLogo size={theme.space[4] + theme.space[1]} />}
      background={partner.google.container}
      color={partner.google.label}
      borderColor={partner.google.stroke}
      radius={theme.radius.pill}
    />
  );
}
