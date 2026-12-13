import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Text, View } from 'react-native';

import { shareInviteCard } from '../../../lib/platform/share';
import { Banner } from '../../../ui/Banner';
import { Button } from '../../../ui/Button';
import { ListRow } from '../../../ui/ListRow';
import { useTheme } from '../../../ui/theme';
import { fontFamily } from '../../../ui/tokens';
import { createInvite, listInvites, revokeInvite, type InviteRow } from '../api';
import { inviteShareUrl } from '../shareUrl';

type Props = { clubId: string; clubName: string; memberCount: number };

export function InviteLinksScreen({ clubId, clubName, memberCount }: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const [rows, setRows] = useState<InviteRow[]>([]);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    const next = await listInvites(clubId);
    setRows(next);
  }, [clubId]);

  useEffect(() => {
    void reload().catch(() => setErrorKey('invites.errors.load'));
  }, [reload]);

  async function onCreate() {
    setBusy(true);
    setErrorKey(null);
    try {
      const created = await createInvite({ clubId });
      // WEB-02: EXPO_PUBLIC_WEB_URL 있으면 `/i/{code}` OG, 없으면 웹앱 `/invite/{code}` (T-013)
      await shareInviteCard({
        title: clubName,
        description: t('invites.shareBody', { count: memberCount }),
        url: inviteShareUrl(created.code),
      });
      await reload();
    } catch {
      setErrorKey('invites.errors.create');
    } finally {
      setBusy(false);
    }
  }

  async function onRevoke(id: string) {
    setBusy(true);
    try {
      await revokeInvite(id);
      await reload();
    } catch {
      setErrorKey('invites.errors.revoke');
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg, padding: theme.space[4] }}>
      <Text
        accessibilityRole="header"
        style={{
          fontFamily: fontFamily.bold,
          fontSize: theme.text.title.fontSize,
          color: theme.colors.ink,
          marginBottom: theme.space[3],
        }}
      >
        {t('invites.title')}
      </Text>
      {errorKey ? <Banner tone="danger" message={t(errorKey)} /> : null}
      <Button
        label={t('invites.create')}
        onPress={() => void onCreate()}
        loading={busy}
        size="lg"
        accessibilityLabel={t('invites.create')}
      />
      <FlatList
        style={{ marginTop: theme.space[4] }}
        data={rows}
        keyExtractor={(item) => item.id}
        ListEmptyComponent={
          <Text style={{ color: theme.colors.inkMuted, fontFamily: fontFamily.regular }}>
            {t('invites.empty')}
          </Text>
        }
        renderItem={({ item }) => (
          <ListRow
            title={item.code}
            subtitle={
              item.revoked
                ? t('invites.revoked')
                : t('invites.uses', { uses: item.uses, max: item.max_uses ?? '∞' })
            }
            value={item.revoked ? undefined : t('invites.revoke')}
            onPress={item.revoked ? undefined : () => void onRevoke(item.id)}
            accessibilityLabel={
              item.revoked
                ? `${item.code}, ${t('invites.revoked')}`
                : `${item.code}, ${t('invites.revoke')}`
            }
          />
        )}
      />
    </View>
  );
}
