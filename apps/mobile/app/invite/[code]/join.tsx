import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, TextInput, View } from 'react-native';

import { acceptInvite } from '../../../src/features/invites/acceptApi';
import { previewInvite } from '../../../src/features/invites/api';
import { inviteBlockReason } from '../../../src/features/invites/errors';
import { Banner } from '../../../src/ui/Banner';
import { Button } from '../../../src/ui/Button';
import { useTheme } from '../../../src/ui/theme';
import { fontFamily } from '../../../src/ui/tokens';

export default function InviteJoinRoute() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const value = typeof code === 'string' ? code : '';
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const [displayName, setDisplayName] = useState('');
  const [requireRealName, setRequireRealName] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    void previewInvite(value)
      .then((p) => setRequireRealName(p.require_real_name))
      .catch((err: unknown) => {
        const reason = inviteBlockReason(err) ?? 'invalid';
        router.replace(`/invite/${value}/blocked?reason=${reason}` as Href);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- router 신원 불안정
  }, [value]);

  async function onJoin() {
    setBusy(true);
    setErrorKey(null);
    try {
      const result = await acceptInvite({
        code: value,
        displayName: displayName.trim() || null,
      });
      if (result.status === 'pending') {
        setPending(true);
        return;
      }
      router.replace('/home' as Href);
    } catch (err: unknown) {
      const reason = inviteBlockReason(err);
      if (reason) {
        router.replace(`/invite/${value}/blocked?reason=${reason}` as Href);
        return;
      }
      setErrorKey('invites.join.failed');
    } finally {
      setBusy(false);
    }
  }

  if (pending) {
    return (
      <View
        style={{
          flex: 1,
          padding: theme.space[4],
          justifyContent: 'center',
          backgroundColor: theme.colors.bg,
        }}
      >
        <Text
          style={{
            fontFamily: fontFamily.bold,
            fontSize: theme.text.title.fontSize,
            color: theme.colors.ink,
          }}
        >
          {t('invites.join.pendingTitle')}
        </Text>
        <Text
          style={{
            fontFamily: fontFamily.regular,
            color: theme.colors.inkMuted,
            marginTop: theme.space[2],
          }}
        >
          {t('invites.join.pendingBody')}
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
        style={{
          fontFamily: fontFamily.bold,
          fontSize: theme.text.title.fontSize,
          color: theme.colors.ink,
        }}
      >
        {t('invites.join.title')}
      </Text>
      {errorKey ? <Banner tone="danger" message={t(errorKey)} /> : null}
      {requireRealName ? (
        <TextInput
          value={displayName}
          onChangeText={setDisplayName}
          placeholder={t('invites.join.displayName')}
          accessibilityLabel={t('invites.join.displayName')}
          style={{
            borderWidth: 1,
            borderColor: theme.colors.lineStrong,
            borderRadius: theme.radius.md,
            minHeight: theme.size.touchMin,
            paddingHorizontal: theme.space[3],
            color: theme.colors.ink,
            backgroundColor: theme.colors.surface,
            fontFamily: fontFamily.regular,
          }}
        />
      ) : null}
      <Button
        label={t('invites.join.submit')}
        onPress={() => void onJoin()}
        loading={busy}
        size="lg"
        accessibilityLabel={t('invites.join.submit')}
      />
    </View>
  );
}
