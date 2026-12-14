import { ActivityIndicator, Pressable, Text, type AccessibilityState } from 'react-native';

import { ariaPressed } from './ariaPressed';
import { useTheme } from './theme';

/** danger-outline: 흰 바탕·테두리·danger 글자 (목업 Record [이의제기]) */
/** inverse: 아이보리 면 + brand 글자 (리프레시 홈 다음 일정 [참석]) */
/** onBrand: brand 면 위 아이보리 테두리·글자 (리프레시 홈 불참·미정) */
export type ButtonVariant =
  | 'primary'
  | 'secondary'
  | 'soft'
  | 'inverse'
  | 'onBrand'
  | 'danger-text'
  | 'danger-outline';
export type ButtonSize = 'md' | 'lg';

type Props = {
  label: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  disabled?: boolean;
  loading?: boolean;
  /** 여러 개 중 고른 것 (목업 aria-pressed, 예: 참석 응답) */
  selected?: boolean;
  accessibilityLabel?: string;
};

export function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  disabled = false,
  loading = false,
  selected,
  accessibilityLabel,
}: Props) {
  const theme = useTheme();
  const height = size === 'lg' ? theme.size.buttonLg : theme.size.touchMin;
  const isDisabled = disabled || loading;

  const bg =
    variant === 'primary'
      ? theme.colors.brand
      : variant === 'soft'
        ? theme.colors.brandSoft
        : variant === 'inverse'
          ? theme.colors.bg
          : variant === 'danger-outline'
            ? theme.colors.surface
            : 'transparent';
  const color =
    variant === 'primary'
      ? theme.colors.onBrand
      : variant === 'danger-text' || variant === 'danger-outline'
        ? theme.colors.danger
        : variant === 'soft' || variant === 'inverse'
          ? theme.colors.brandText
          : variant === 'onBrand'
            ? theme.colors.bg
            : theme.colors.ink;
  const borderWidth =
    variant === 'secondary' || variant === 'danger-outline' || variant === 'onBrand' ? 1 : 0;
  // brand 면 위: brandSoft를 옅은 테두리로 (hex 하드코딩 금지)
  const borderColor = variant === 'onBrand' ? theme.colors.brandSoft : theme.colors.lineStrong;

  const accessibilityState: AccessibilityState = {
    disabled: isDisabled,
    busy: loading,
    ...(selected === undefined ? {} : { selected }),
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={accessibilityState}
      aria-busy={loading || undefined}
      {...ariaPressed(selected)}
      disabled={isDisabled}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: height,
        paddingHorizontal: theme.space[4],
        borderRadius: theme.radius.md,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: bg,
        borderWidth,
        borderColor,
        opacity: isDisabled ? 0.5 : pressed ? 0.85 : 1,
      })}
    >
      {loading ? (
        <ActivityIndicator color={color} />
      ) : (
        <Text
          numberOfLines={theme.textScale > 1 ? 2 : 1}
          style={{ ...theme.text.label, color, textAlign: 'center' }}
        >
          {label}
        </Text>
      )}
    </Pressable>
  );
}
