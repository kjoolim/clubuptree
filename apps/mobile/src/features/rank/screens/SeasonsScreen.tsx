import { router, type Href } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, Text, View } from 'react-native';

import { Banner } from '../../../ui/Banner';
import { Button } from '../../../ui/Button';
import { EmptyState } from '../../../ui/EmptyState';
import { ListRow } from '../../../ui/ListRow';
import { useTheme } from '../../../ui/theme';
import { fontFamily } from '../../../ui/tokens';
import { useClubStore } from '../../club/clubStore';
import { closeSeason, createSeason, listSeasons, type SeasonRow } from '../api';

export function SeasonsScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const clubId = useClubStore((s) => s.activeClubId);
  const clubs = useClubStore((s) => s.clubs);
  const club = clubs.find((c) => c.id === clubId);
  const isAdmin = club?.role === 'owner' || club?.role === 'admin';
  const [rows, setRows] = useState<SeasonRow[]>([]);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    if (!clubId) return;
    setError(false);
    setRows(await listSeasons(clubId));
  }, [clubId]);

  useEffect(() => {
    void reload().catch(() => setError(true));
  }, [reload]);

  if (!clubId) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.colors.bg, justifyContent: 'center' }}>
        <EmptyState message={t('rank.noClub')} actionLabel={t('rank.refresh')} onAction={() => undefined} />
      </View>
    );
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.colors.bg }}
      contentContainerStyle={{ padding: theme.space[4], gap: theme.space[3] }}
    >
      <Text
        accessibilityRole="header"
        style={{ fontFamily: fontFamily.bold, fontSize: theme.text.title.fontSize, color: theme.colors.ink }}
      >
        {t('rank.seasonsTitle')}
      </Text>
      {error ? <Banner tone="danger" message={t('rank.error')} /> : null}
      {isAdmin ? (
        <Button
          label={t('rank.seasonCreate')}
          disabled={busy}
          onPress={() => {
            setBusy(true);
            void createSeason(clubId)
              .then(() => reload())
              .catch(() => setError(true))
              .finally(() => setBusy(false));
          }}
        />
      ) : null}
      {rows.length === 0 ? (
        <EmptyState message={t('rank.seasonsEmpty')} actionLabel={t('rank.refresh')} onAction={() => void reload().catch(() => setError(true))} />
      ) : (
        rows.map((season) => {
          const closed = Boolean(season.closed_at);
          const champion = season.final_standings?.badge as { user_id?: string } | undefined;
          return (
            <View key={season.id} style={{ gap: theme.space[2] }}>
              <ListRow
                title={season.name}
                subtitle={t('rank.seasonRange', { start: season.starts_on, end: season.ends_on })}
                value={closed ? t('rank.seasonClosed') : t('rank.seasonOpen')}
                onPress={
                  closed
                    ? () => router.push(`/(tabs)/rank?season=${season.id}` as Href)
                    : undefined
                }
              />
              {closed && champion?.user_id ? (
                <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>
                  {t('rank.seasonChampion')}
                </Text>
              ) : null}
              {isAdmin && !closed ? (
                <Button
                  label={t('rank.seasonClose')}
                  variant="secondary"
                  disabled={busy}
                  onPress={() => {
                    setBusy(true);
                    void closeSeason(season.id)
                      .then(() => reload())
                      .catch(() => setError(true))
                      .finally(() => setBusy(false));
                  }}
                />
              ) : null}
            </View>
          );
        })
      )}
    </ScrollView>
  );
}
