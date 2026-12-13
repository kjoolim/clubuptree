import { useQueryClient } from '@tanstack/react-query';
import { Redirect, useRouter, type Href } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Text, View } from 'react-native';

import { useAuth } from '../../../lib/auth/AuthContext';
import { logout } from '../../me/logout';
import { Button } from '../../../ui/Button';
import { useTheme } from '../../../ui/theme';
import { fontFamily } from '../../../ui/tokens';
import { useClubStore } from '../clubStore';
import { resolveSignedInEntryHref } from '../resolveSignedInEntryHref';

/** SCR-005 클럽 시작 — 이미 클럽이 있으면 홈/전환으로 보낸다 */
export function StartClubScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { signOut, profile } = useAuth();
  const hydrated = useClubStore((s) => s.hydrated);
  const clubs = useClubStore((s) => s.clubs);
  const activeClubId = useClubStore((s) => s.activeClubId);
  const entryChoiceDone = useClubStore((s) => s.entryChoiceDone);

  if (!hydrated) {
    return (
      <View
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: theme.colors.bg,
        }}
      >
        <ActivityIndicator color={theme.colors.brand} accessibilityLabel="loading" />
      </View>
    );
  }

  const entry = resolveSignedInEntryHref({
    clubCount: clubs.length,
    activeClubId,
    entryChoiceDone,
  });
  if (entry !== '/start') {
    const href =
      entry === '/club/switch' ? ('/club/switch?from=entry' as Href) : (entry as Href);
    return <Redirect href={href} />;
  }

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
