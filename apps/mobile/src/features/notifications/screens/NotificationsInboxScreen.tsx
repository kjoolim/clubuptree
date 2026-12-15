import { router, type Href } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Text, View } from 'react-native';

import { goBackOrReplace } from '../../../lib/navigation';
import { Banner } from '../../../ui/Banner';
import { ListRow } from '../../../ui/ListRow';
import { ScreenHeader } from '../../../ui/ScreenHeader';
import { useTheme } from '../../../ui/theme';
import { fontFamily } from '../../../ui/tokens';
import { listMyNotifications, markNotificationRead } from '../api';

type Row = Awaited<ReturnType<typeof listMyNotifications>>[number];

export function NotificationsInboxScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const [rows, setRows] = useState<Row[]>([]);
  const [error, setError] = useState(false);

  const reload = useCallback(async () => {
    setRows(await listMyNotifications(50));
  }, []);

  useEffect(() => {
    void reload().catch(() => setError(true));
  }, [reload]);

  async function openRow(row: Row) {
    try {
      await markNotificationRead(row.id);
    } catch {
      // ignore
    }
    router.push(row.deeplink as Href);
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <ScreenHeader
        title={t('notifications.inbox.title')}
        leading={{
          kind: 'back',
          label: t('me.back'),
          onPress: () => goBackOrReplace('/(tabs)/home' as Href),
        }}
      />
      <FlatList
        contentContainerStyle={{ padding: theme.space[4], gap: theme.space[2] }}
        data={rows}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={
          <View style={{ gap: theme.space[2], marginBottom: theme.space[2] }}>
            {error ? <Banner tone="danger" message={t('notifications.inbox.error')} /> : null}
          </View>
        }
        ListEmptyComponent={
          <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>
            {t('notifications.inbox.empty')}
          </Text>
        }
        renderItem={({ item }) => (
          <ListRow
            title={t(item.title_key, item.params as Record<string, unknown>)}
            subtitle={item.read_at ? undefined : t('notifications.inbox.unread')}
            onPress={() => void openRow(item)}
            accessibilityLabel={t(item.title_key, item.params as Record<string, unknown>)}
          />
        )}
      />
    </View>
  );
}
