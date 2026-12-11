import { useRouter, type Href } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Text, View } from 'react-native';

import { Banner } from '../../../ui/Banner';
import { Button } from '../../../ui/Button';
import { ListRow } from '../../../ui/ListRow';
import { useTheme } from '../../../ui/theme';
import { fontFamily } from '../../../ui/tokens';
import { useClubStore } from '../../club/clubStore';
import { listClubEvents } from '../rsvpApi';

export function EventsListScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const { activeClubId } = useClubStore();
  const [rows, setRows] = useState<Awaited<ReturnType<typeof listClubEvents>>>([]);
  const [error, setError] = useState(false);

  const reload = useCallback(async () => {
    if (!activeClubId) return;
    setRows(await listClubEvents(activeClubId));
  }, [activeClubId]);

  useEffect(() => {
    void reload().catch(() => setError(true));
  }, [reload]);

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg, padding: theme.space[4] }}>
      <Text accessibilityRole="header" style={{ fontFamily: fontFamily.bold, fontSize: theme.text.title.fontSize, color: theme.colors.ink }}>
        {t('events.list.title')}
      </Text>
      {error ? <Banner tone="danger" message={t('events.list.error')} /> : null}
      <Button
        label={t('events.editor.title')}
        onPress={() => router.push('/event/new' as Href)}
        accessibilityLabel={t('events.editor.title')}
      />
      <Button
        label={t('events.plan.entry')}
        variant="secondary"
        onPress={() => router.push('/club/series' as Href)}
      />
      <FlatList
        data={rows}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <ListRow
            title={item.title}
            subtitle={`${new Date(item.starts_at).toLocaleString()}${item.place_name ? ` · ${item.place_name}` : ''}`}
            value={item.cancelled_at ? t('events.cancelledBadge') : t('events.list.going', { count: item.going_count })}
            struck={Boolean(item.cancelled_at)}
            onPress={() => router.push(`/event/${item.id}` as Href)}
            accessibilityLabel={item.cancelled_at ? `${item.title}, ${t('events.cancelledBadge')}` : item.title}
          />
        )}
        ListEmptyComponent={
          <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted, marginTop: theme.space[4] }}>
            {t('events.list.empty')}
          </Text>
        }
      />
    </View>
  );
}
