import { Pressable, Text } from 'react-native';

import { ariaPressed } from './ariaPressed';
import { useTheme } from './theme';

type Props = {
  label: string;
  selected?: boolean;
  dashed?: boolean;
  /** 명부(앱 미가입) 등 — 누르지 못하고 회색으로 (CLU-170 A3) */
  disabled?: boolean;
  onPress?: () => void;
  accessibilityLabel?: string;
};

export function Chip({
  label,
  selected = false,
  dashed = false,
  disabled = false,
  onPress,
  accessibilityLabel,
}: Props) {
  const theme = useTheme();
  const showSelected = selected && !disabled;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={
        disabled ? { selected: showSelected, disabled: true } : { selected: showSelected }
      }
      {...ariaPressed(showSelected)}
      {...(disabled ? { disabled: true as const } : {})}
      onPress={disabled ? undefined : onPress}
      style={{
        minHeight: theme.size.touchMin,
        paddingHorizontal: theme.space[3],
        justifyContent: 'center',
        borderRadius: theme.radius.pill,
        borderWidth: 1,
        borderStyle: dashed ? 'dashed' : 'solid',
        borderColor: disabled
          ? theme.colors.line
          : showSelected
            ? theme.colors.brand
            : theme.colors.lineStrong,
        backgroundColor: disabled
          ? theme.colors.surfaceAlt
          : showSelected
            ? theme.colors.brandSoft
            : theme.colors.surface,
        opacity: disabled ? 0.85 : 1,
      }}
    >
      <Text
        style={{
          ...theme.text.caption,
          color: disabled
            ? theme.colors.inkMuted
            : showSelected
              ? theme.colors.brandText
              : theme.colors.ink,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}
