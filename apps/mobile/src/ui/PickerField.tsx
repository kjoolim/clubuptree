import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';

import { formatDateLabel, formatTimeLabel } from '../lib/datetime';
import { PickerInput } from '../lib/platform/pickerInput';
import { useTheme } from './theme';

export type PickerFieldProps = {
  value: string;
  onChange: (value: string) => void;
  accessibilityLabel: string;
  placeholder?: string;
  invalid?: boolean;
};

export function PickerField({
  mode,
  value,
  onChange,
  accessibilityLabel,
  placeholder,
  invalid,
}: PickerFieldProps & { mode: 'date' | 'time' }) {
  const theme = useTheme();
  const { i18n } = useTranslation();
  const locale = i18n?.language ?? 'ko';
  const label = mode === 'date' ? formatDateLabel(value, locale) : formatTimeLabel(value, locale);

  return (
    <PickerInput mode={mode} value={value} onChange={onChange} accessibilityLabel={accessibilityLabel}>
      <View
        style={{
          minHeight: theme.size.touchMin,
          justifyContent: 'center',
          paddingHorizontal: theme.space[3],
          borderWidth: 1,
          borderRadius: theme.radius.md,
          borderColor: invalid ? theme.colors.danger : theme.colors.lineStrong,
          backgroundColor: theme.colors.surface,
        }}
      >
        <Text style={{ ...theme.text.body, color: label ? theme.colors.ink : theme.colors.lineStrong }}>
          {label || placeholder || ''}
        </Text>
      </View>
    </PickerInput>
  );
}
