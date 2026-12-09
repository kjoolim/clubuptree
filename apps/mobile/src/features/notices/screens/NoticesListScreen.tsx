import { router, type Href } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Text, View } from 'react-native';

import { Banner } from '../../../ui/Banner';
import { BottomActionBar } from '../../../ui/BottomActionBar';
import { ListRow } from '../../../ui/ListRow';
import { useTheme } from '../../../ui/theme';
import { fontFamily } from '../../../ui/tokens';
import { useClubStore } from '../../club/clubStore';
import { listClubNotices } from '../api';

type Row = Awaited<ReturnType<typeof listClubNotices>>[number];

export function NoticesListScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { activeClubId } = useClubStore();
  const [rows, setRows] = useState<Row[]>([]);
  const [error, setError] = useState(false);

  const reload = useCallback(async () => {
    if (!activeClubId) return;
    setRows(await listClubNotices(activeClubId));
  }, [activeClubId]);

  useEffect(() => {
    void reload().catch(() => setError(true));
  }, [reload]);

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <FlatList
        contentContainerStyle={{ padding: theme.space[4], gap: theme.space[2], paddingBottom: 120 }}
        data={rows}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={
          <View style={{ gap: theme.space[2], marginBottom: theme.space[2] }}>
            <Text accessibilityRole="header" style={{ fontFamily: fontFamily.bold, fontSize: theme.text.title.fontSize, color: theme.colors.ink }}>
              {t('notices.list.title')}
            </Text>
            {error ? <Banner tone="danger" message={t('notices.list.error')} /> : null}
          </View>
        }
        ListEmptyComponent={
          <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>{t('notices.list.empty')}</Text>
        }
        renderItem={({ item }) => (
          <ListRow
            title={item.pinned ? t('notices.list.pinnedTitle', { title: item.title }) : item.title}
            subtitle={t('notices.list.readCount', { count: item.read_count })}
            onPress={() => router.push(`/notice/${item.id}` as Href)}
            accessibilityLabel={item.title}
          />
        )}
      />
      <BottomActionBar
        actions={[
          {
            label: t('notices.editor.title'),
            onPress: () => router.push('/notice/new' as Href),
            variant: 'primary',
          },
        ]}
      />
    </View>
  );
}
