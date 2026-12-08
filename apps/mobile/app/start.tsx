import { useRouter, type Href } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';

import { useAuth } from '../src/lib/auth/AuthContext';
import { Button } from '../src/ui/Button';
import { useTheme } from '../src/ui/theme';
import { fontFamily } from '../src/ui/tokens';

/** SCR-005 자리 — T-011에서 클럽 만들기/초대코드 연결 */
export default function StartRoute() {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const { signOut, profile } = useAuth();

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: theme.colors.bg,
        padding: theme.space[4],
        justifyContent: 'center',
        gap: theme.space[4],
      }}
    >
      <Text
        accessibilityRole="header"
        style={{
          fontFamily: fontFamily.bold,
          fontSize: theme.text.title.fontSize,
          color: theme.colors.ink,
        }}
      >
        {t('auth.start.title')}
      </Text>
      <Text
        style={{
          fontFamily: fontFamily.regular,
          fontSize: theme.text.body.fontSize,
          color: theme.colors.inkMuted,
        }}
      >
        {t('auth.start.hello', { name: profile?.nickname ?? '' })}
      </Text>
      <Button
        label={t('auth.start.goHome')}
        onPress={() => router.replace('/home' as Href)}
        size="lg"
        accessibilityLabel={t('auth.start.goHome')}
      />
      <Button
        label={t('auth.logout')}
        onPress={() => void signOut()}
        variant="secondary"
        accessibilityLabel={t('auth.logout')}
      />
    </View>
  );
}
