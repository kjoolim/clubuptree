import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Share, Text, View } from 'react-native';

import { Banner } from '../../../ui/Banner';
import { BottomActionBar } from '../../../ui/BottomActionBar';
import { ListRow } from '../../../ui/ListRow';
import { useTheme } from '../../../ui/theme';
import { fontFamily } from '../../../ui/tokens';
import { useClubStore } from '../../club/clubStore';
import { getAwardHistory, type AwardHistoryRow } from '../api';

function historyToCsv(rows: AwardHistoryRow[]) {
  const header = 'date,award,member,override_reason,next_eligible';
  const lines = rows.map((r) =>
    [
      r.granted_at,
      r.award_name,
      r.user_name,
      r.override_reason ?? '',
      r.next_eligible_at ?? '',
    ]
      .map((c) => `"${String(c).replace(/"/g, '""')}"`)
      .join(','),
  );
  return [header, ...lines].join('\n');
}

export function AwardHistoryScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { activeClubId, clubs } = useClubStore();
  const isAdmin = ['owner', 'admin'].includes(
    clubs.find((c) => c.id === activeClubId)?.role ?? '',
  );
  const [rows, setRows] = useState<AwardHistoryRow[]>([]);
  const [error, setError] = useState(false);

  const reload = useCallback(async () => {
    if (!activeClubId) return;
    setRows(await getAwardHistory(activeClubId));
  }, [activeClubId]);

  useEffect(() => {
    void reload().catch(() => setError(true));
  }, [reload]);

  async function onExport() {
    await Share.share({ message: historyToCsv(rows), title: t('awards.history.exportTitle') });
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <FlatList
        contentContainerStyle={{ padding: theme.space[4], gap: theme.space[2], paddingBottom: 120 }}
        data={rows}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={
          <View style={{ gap: theme.space[2], marginBottom: theme.space[2] }}>
            <Text accessibilityRole="header" style={{ fontFamily: fontFamily.bold, fontSize: theme.text.title.fontSize, color: theme.colors.ink }}>
              {t('awards.history.title')}
            </Text>
            <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>{t('awards.history.hint')}</Text>
            {error ? <Banner tone="danger" message={t('awards.history.error')} /> : null}
          </View>
        }
        renderItem={({ item }) => (
          <ListRow
            title={`${item.award_name} · ${item.user_name}`}
            subtitle={t('awards.history.row', {
              date: new Date(item.granted_at).toLocaleDateString(),
              next: isAdmin && item.next_eligible_at
                ? new Date(item.next_eligible_at).toLocaleDateString()
                : '—',
            })}
          />
        )}
        ListEmptyComponent={
          <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>{t('awards.history.empty')}</Text>
        }
      />
      <BottomActionBar
        actions={[{ label: t('awards.history.export'), onPress: () => void onExport(), variant: 'secondary' }]}
      />
    </View>
  );
}