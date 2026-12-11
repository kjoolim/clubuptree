import { useQueryClient } from '@tanstack/react-query';
import { useRouter, type Href } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';

import { useAuth } from '../../../lib/auth/AuthContext';
import { logout } from '../../me/logout';
import { Button } from '../../../ui/Button';
import { useTheme } from '../../../ui/theme';
import { fontFamily } from '../../../ui/tokens';

export function StartClubScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { signOut, profile } = useAuth();

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: theme.colors.bg,
        padding: theme.space[4],
        justifyContent: 'center',
        gap: theme.space[3],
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
          marginBottom: theme.space[4],
        }}
      >
        {t('auth.start.hello', { name: profile?.nickname ?? '' })}
      </Text>
      <Button
        label={t('club.create.cta')}
        onPress={() => router.push('/club/new' as Href)}
        size="lg"
        accessibilityLabel={t('club.create.cta')}
      />
      <Button
        label={t('club.create.inviteCodeSoon')}
        onPress={() => undefined}
        variant="secondary"
        disabled
        accessibilityLabel={t('club.create.inviteCodeSoon')}
      />
      <Button
        label={t('auth.start.goHome')}
        onPress={() => router.replace('/home' as Href)}
        variant="soft"
        accessibilityLabel={t('auth.start.goHome')}
      />
      <Button
        label={t('auth.logout')}
        onPress={() =>
          void logout({ signOut, queryClient }).then(() => router.replace('/login' as Href))
        }
        variant="secondary"
        accessibilityLabel={t('auth.logout')}
      />
    </View>
  );
}
