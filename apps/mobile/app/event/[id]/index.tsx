import { useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';

import { useTheme } from '../../../src/ui/theme';
import { fontFamily } from '../../../src/ui/tokens';

/** T-021에서 상세·RSVP로 채움 */
export default function EventDetailPlaceholder() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <View style={{ flex: 1, padding: theme.space[4], backgroundColor: theme.colors.bg, gap: theme.space[2] }}>
      <Text accessibilityRole="header" style={{ fontFamily: fontFamily.bold, fontSize: theme.text.title.fontSize, color: theme.colors.ink }}>
        {t('events.detail.placeholderTitle')}
      </Text>
      <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>
        {t('events.detail.placeholderBody', { id })}
      </Text>
    </View>
  );
}
