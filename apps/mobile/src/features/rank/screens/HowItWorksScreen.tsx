import type { Href } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Text } from 'react-native';

import { ScrollScreen } from '../../../ui/ScrollScreen';
import { useTheme } from '../../../ui/theme';
import { fontFamily } from '../../../ui/tokens';

export function HowItWorksScreen() {
  const { t } = useTranslation();
  const theme = useTheme();

  return (
    <ScrollScreen
      title={t('rank.how.title')}
      backLabel={t('me.back')}
      fallbackHref={'/rank' as Href}
      contentContainerStyle={{ gap: theme.space[3] }}
    >
      <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.ink, lineHeight: 26 }}>
        {t('rank.how.body')}
      </Text>
      <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted, lineHeight: 24 }}>
        {t('rank.how.provisional')}
      </Text>
    </ScrollScreen>
  );
}
