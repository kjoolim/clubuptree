import { Text, View } from 'react-native';

import { t } from '../i18n';
import { useTheme } from '../../ui/theme';

type Props = {
  visible: boolean;
  failedCount?: number;
};

export function OfflineBanner({ visible, failedCount = 0 }: Props) {
  const theme = useTheme();
  if (!visible && failedCount === 0) return null;

  const message =
    failedCount > 0
      ? t('outbox.failed', { count: failedCount })
      : t('outbox.offline');

  return (
    <View
      accessibilityRole="text"
      accessibilityLabel={message}
      style={{
        paddingHorizontal: theme.space[4],
        paddingVertical: theme.space[2],
        backgroundColor: failedCount > 0 ? theme.colors.danger : theme.colors.surfaceAlt,
      }}
    >
      <Text
        style={{
          ...theme.text.caption,
          color: failedCount > 0 ? theme.colors.onBrand : theme.colors.inkMuted,
          textAlign: 'center',
        }}
      >
        {message}
      </Text>
    </View>
  );
}
