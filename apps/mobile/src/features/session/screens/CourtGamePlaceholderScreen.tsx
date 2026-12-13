import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';

import { Banner } from '../../../ui/Banner';
import { ScreenHeader } from '../../../ui/ScreenHeader';
import { useTheme } from '../../../ui/theme';

/** SCR-611 자리표시 (T-134에서 BadmintonCourt 본구현) */
export function CourtGamePlaceholderScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string; gameId: string }>();

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <ScreenHeader
        title={t('session.court.placeholderTitle')}
        leading={{
          kind: 'back',
          label: t('session.board.back'),
          onPress: () =>
            id
              ? router.replace(`/session/${id}` as Href)
              : router.canGoBack()
                ? router.back()
                : router.replace('/home' as Href),
        }}
      />
      <View style={{ padding: theme.space[4] }}>
        <Banner tone="info" message={t('session.court.placeholderBody')} />
        <Text style={{ ...theme.text.body, color: theme.colors.inkMuted, marginTop: theme.space[3] }}>
          {t('session.court.placeholderHint')}
        </Text>
      </View>
    </View>
  );
}
