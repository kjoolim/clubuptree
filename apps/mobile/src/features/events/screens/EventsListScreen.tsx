import { useRouter, type Href } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Text, View } from 'react-native';

import { deviceTimeZone, formatDateTimeLabel } from '../../../lib/datetime';
import { Banner } from '../../../ui/Banner';
import { Button } from '../../../ui/Button';
import { ListRow } from '../../../ui/ListRow';
import { ScreenHeader } from '../../../ui/ScreenHeader';
import { useTheme } from '../../../ui/theme';
import { fontFamily } from '../../../ui/tokens';
import { useClubStore } from '../../club/clubStore';
import { listClubEvents } from '../rsvpApi';

/** SCR-402 일정 목록 (FR-A05) */
export function EventsListScreen() {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const { activeClubId } = useClubStore();
  const [rows, setRows] = useState<Awaited<ReturnType<typeof listClubEvents>>>([]);
  const [error, setError] = useState(false);
  const tz = deviceTimeZone();
  const locale = i18n.language;

  const reload = useCallback(async () => {
    if (!activeClubId) return;
    setRows(await listClubEvents(activeClubId));
  }, [activeClubId]);

  useEffect(() => {
    void reload().catch(() => setError(true));
  }, [reload]);

  function back() {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)' as Href);
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <ScreenHeader
        title={t('events.list.title')}
        leading={{ kind: 'back', label: t('events.list.back'), onPress: back }}
      />
      <View style={{ flex: 1, padding: theme.space[4] }}>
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
          renderItem={({ item }) => {
            const when = formatDateTimeLabel(item.starts_at, tz, locale);
            const subtitle = item.place_name ? `${when} · ${item.place_name}` : when;
            return (
              <ListRow
                title={item.title}
                subtitle={subtitle}
                value={
                  item.cancelled_at
                    ? t('events.cancelledBadge')
                    : t('events.list.going', { count: item.going_count })
                }
                struck={Boolean(item.cancelled_at)}
                onPress={() => router.push(`/event/${item.id}` as Href)}
                accessibilityLabel={
                  item.cancelled_at ? `${item.title}, ${t('events.cancelledBadge')}` : item.title
                }
              />
            );
          }}
          ListEmptyComponent={
            <Text
              style={{
                fontFamily: fontFamily.regular,
                color: theme.colors.inkMuted,
                marginTop: theme.space[4],
              }}
            >
              {t('events.list.empty')}
            </Text>
          }
        />
      </View>
    </View>
  );
}
