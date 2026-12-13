import { useRouter, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  cancelAccountDeletion,
  fetchAccountDeletionStatus,
  type AccountDeletionStatus,
} from '../../account/api';
import { Banner } from '../../../ui/Banner';
import { Button } from '../../../ui/Button';
import { ScreenHeader } from '../../../ui/ScreenHeader';
import { Skeleton } from '../../../ui/Skeleton';
import { useTheme } from '../../../ui/theme';

/** 유예 중 로그인 시 삭제 취소 (T-090) */
export function AccountDeletionCancelScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [status, setStatus] = useState<AccountDeletionStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    void fetchAccountDeletionStatus()
      .then(setStatus)
      .catch(() => setStatus({ status: 'none', scheduled_at: null }));
  }, []);

  async function onCancel() {
    setBusy(true);
    setError(null);
    try {
      await cancelAccountDeletion();
      setDone(true);
      router.replace('/me' as Href);
    } catch {
      setError(t('me.account.cancelError'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg, paddingTop: insets.top }}>
      <ScreenHeader
        title={t('me.account.cancelTitle')}
        leading={{ kind: 'back', label: t('me.account.close'), onPress: () => router.replace('/me' as Href) }}
      />
      <View style={{ padding: theme.space[4], gap: theme.space[3], flex: 1 }}>
        {!status ? <Skeleton height={80} /> : null}
        {status ? (
          <>
            <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
              {t('me.account.cancelBody')}
            </Text>
            <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
              {t('me.account.cancelInviteNote')}
            </Text>
            {status.scheduled_at ? (
              <Text style={{ ...theme.text.bodyStrong, color: theme.colors.ink }}>
                {t('me.account.cancelScheduled')}: {status.scheduled_at}
              </Text>
            ) : null}
            {error ? <Banner tone="danger" message={error} /> : null}
            {done ? <Banner tone="info" message={t('me.account.cancelDone')} /> : null}
            <Button
              label={t('me.account.cancelConfirm')}
              loading={busy}
              onPress={() => void onCancel()}
            />
          </>
        ) : null}
      </View>
    </View>
  );
}
