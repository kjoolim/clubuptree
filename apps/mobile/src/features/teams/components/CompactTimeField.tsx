import { Text, View } from 'react-native';

import { PickerInput } from '../../../lib/platform/pickerInput';
import { useTheme } from '../../../ui/theme';
import { tabularNums } from '../../../ui/tokens';

/** 티타임 표 시간 칸 — HH:mm, 고정폭, 한 줄 (T-055x) */
export function CompactTimeField({
  value,
  onChange,
  accessibilityLabel,
  placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  accessibilityLabel: string;
  placeholder: string;
}) {
  const theme = useTheme();
  const width = theme.size.teeTimeCol;

  return (
    <PickerInput mode="time" value={value} onChange={onChange} accessibilityLabel={accessibilityLabel}>
      <View
        style={{
          width,
          minWidth: width,
          maxWidth: width,
          flexGrow: 0,
          flexShrink: 0,
          minHeight: theme.size.touchMin,
          justifyContent: 'center',
          paddingHorizontal: theme.space[1],
          borderWidth: 1,
          borderRadius: theme.radius.md,
          borderColor: theme.colors.lineStrong,
          backgroundColor: theme.colors.surface,
        }}
      >
        <Text
          numberOfLines={1}
          ellipsizeMode="clip"
          style={{
            ...theme.text.body,
            ...tabularNums,
            color: value ? theme.colors.ink : theme.colors.lineStrong,
            textAlign: 'center',
          }}
        >
          {value || placeholder}
        </Text>
      </View>
    </PickerInput>
  );
}
