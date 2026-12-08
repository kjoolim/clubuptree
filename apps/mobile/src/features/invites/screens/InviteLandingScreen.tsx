import { useRouter, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Text, View } from 'react-native';

import { useAuth } from '../../../lib/auth/AuthContext';
import { Banner } from '../../../ui/Banner';
import { Button } from '../../../ui/Button';
import { useTheme } from '../../../ui/theme';
import { fontFamily } from '../../../ui/tokens';
import { previewInvite, type InvitePreview } from '../api';

type Props = { code: string };

export function InviteLandingScreen({ code }: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const { session, rememberReturnTo } = useAuth();
  const [preview, setPreview] = useState<InvitePreview | null>(null);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    previewInvite(code)
      .then((data) => {
        if (!cancelled) setPreview(data);
      })
      .catch(() => {
        if (!cancelled) setErrorKey('invites.landing.invalid');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [code]);

  function continueJoin() {
    const path = `/invite/${code}`;
    if (!session) {
      rememberReturnTo(path);
      router.push('/login' as Href);
      return;
    }
    router.push(`/invite/${code}/join` as Href);
  }

  if (loading) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={theme.colors.brand} accessibilityLabel="loading" />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg, padding: theme.space[4], justifyContent: 'center', gap: theme.space[3] }}>
      <Text accessibilityRole="header" style={{ fontFamily: fontFamily.bold, fontSize: theme.text.title.fontSize, color: theme.colors.ink }}>
        {t('invites.landing.title')}
      </Text>
      {errorKey ? <Banner tone="danger" message={t(errorKey)} /> : null}
      {preview ? (
        <>
          <Text style={{ fontFamily: fontFamily.semibold, fontSize: theme.text.heading.fontSize, color: theme.colors.ink }}>
            {preview.club.name}
          </Text>
          <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>
            {t('invites.landing.meta', {
              sport: preview.club.sport,
              count: preview.member_count,
              region: preview.club.region ?? '',
            })}
          </Text>
          <Button
            label={session ? t('invites.landing.join') : t('invites.landing.loginThenJoin')}
            onPress={continueJoin}
            size="lg"
            accessibilityLabel={session ? t('invites.landing.join') : t('invites.landing.loginThenJoin')}
          />
        </>
      ) : null}
    </View>
  );
}
