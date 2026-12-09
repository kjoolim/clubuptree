import { useTranslation } from 'react-i18next';
import { ScrollView, Text, View } from 'react-native';

import { useTheme } from '../../../ui/theme';
import { fontFamily } from '../../../ui/tokens';

export function HowItWorksScreen() {
  const { t } = useTranslation();
  const theme = useTheme();

  return (
    <ScrollView style={{ flex: 1, backgroundColor: theme.colors.bg }} contentContainerStyle={{ padding: theme.space[4], gap: theme.space[3] }}>
      <Text
        accessibilityRole="header"
        style={{ fontFamily: fontFamily.bold, fontSize: theme.text.title.fontSize, color: theme.colors.ink }}
      >
        {t('rank.how.title')}
      </Text>
      <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.ink, lineHeight: 26 }}>
        {t('rank.how.body')}
      </Text>
      <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted, lineHeight: 24 }}>
        {t('rank.how.provisional')}
      </Text>
    </ScrollView>
  );
}
