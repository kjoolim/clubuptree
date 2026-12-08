import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';

import { Button } from '../../../src/ui/Button';
import { useTheme } from '../../../src/ui/theme';
import { fontFamily } from '../../../src/ui/tokens';

/** T-014에서 accept_invite 연결 — 자리 화면 */
export default function InviteJoinPlaceholder() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const value = typeof code === 'string' ? code : '';

  return (
    <View style={{ flex: 1, padding: theme.space[4], justifyContent: 'center', backgroundColor: theme.colors.bg, gap: theme.space[3] }}>
      <Text style={{ fontFamily: fontFamily.bold, fontSize: theme.text.title.fontSize, color: theme.colors.ink }}>
        {t('invites.landing.joinSoon')}
      </Text>
      <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>{value}</Text>
      <Button
        label={t('invites.landing.back')}
        onPress={() => router.replace(`/invite/${value}` as Href)}
        accessibilityLabel={t('invites.landing.back')}
      />
    </View>
  );
}
