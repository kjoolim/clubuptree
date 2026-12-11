import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';

import { useAuth } from '../../../lib/auth/AuthContext';
import { Banner } from '../../../ui/Banner';
import { Button } from '../../../ui/Button';
import { Card } from '../../../ui/Card';
import { useTheme } from '../../../ui/theme';
import { claimRosterMember, previewRosterClaim, type RosterClaimPreview } from '../api';

/** SCR-432 명부 회원 계정 연결 (T-019a, FR-A22) */
export function RosterClaimScreen() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const value = typeof token === 'string' ? token : '';
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const { ready, user, rememberReturnTo } = useAuth();
  const [preview, setPreview] = useState<RosterClaimPreview | null>(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loadingPreview, setLoadingPreview] = useState(true);

  useEffect(() => {
    if (!value) {
      setError(true);
      setLoadingPreview(false);
      return;
    }
    let alive = true;
    setLoadingPreview(true);
    void previewRosterClaim(value)
      .then((next) => {
        if (alive) {
          setPreview(next);
          setError(false);
        }
      })
      .catch(() => {
        if (alive) {
          setPreview(null);
          setError(true);
        }
      })
      .finally(() => {
        if (alive) setLoadingPreview(false);
      });
    return () => {
      alive = false;
    };
  }, [value]);

  useEffect(() => {
    if (!ready || user || !value || error) return;
    rememberReturnTo(`/roster/claim/${value}`);
    router.replace('/login' as Href);
  }, [ready, user, value, error, rememberReturnTo, router]);

  async function onClaim() {
    setBusy(true);
    setError(false);
    try {
      await claimRosterMember(value);
      router.replace('/home' as Href);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  if (!ready || (!user && !error)) {
    return (
      <View
        style={{
          flex: 1,
          padding: theme.space[4],
          justifyContent: 'center',
          backgroundColor: theme.colors.bg,
        }}
      >
        <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
          {t('roster.claimLoading')}
        </Text>
      </View>
    );
  }

  return (
    <View
      style={{
        flex: 1,
        padding: theme.space[4],
        justifyContent: 'center',
        backgroundColor: theme.colors.bg,
        gap: theme.space[3],
      }}
    >
      <Text
        accessibilityRole="header"
        style={{ ...theme.text.title, color: theme.colors.ink }}
      >
        {t('roster.claimTitle')}
      </Text>

      {loadingPreview ? (
        <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
          {t('roster.claimLoading')}
        </Text>
      ) : null}

      {error ? <Banner tone="danger" message={t('roster.claimInvalid')} /> : null}

      {preview && !error ? (
        <Card accessibilityLabel={t('roster.claimCardA11y', { name: preview.member_name })}>
          <View style={{ gap: theme.space[2] }}>
            <Text style={{ ...theme.text.heading, color: theme.colors.ink }}>
              {t('roster.claimConfirm', { name: preview.member_name })}
            </Text>
            <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
              {t('roster.claimBody', {
                name: preview.member_name,
                club: preview.club_name,
              })}
            </Text>
          </View>
        </Card>
      ) : null}

      {preview && !error ? (
        <Button
          label={t('roster.claim')}
          onPress={() => void onClaim()}
          loading={busy}
          size="lg"
          accessibilityLabel={t('roster.claim')}
        />
      ) : null}
    </View>
  );
}
