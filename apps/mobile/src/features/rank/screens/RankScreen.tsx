import { router, type Href } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Pressable, Text, View } from 'react-native';

import { useAuth } from '../../../lib/auth/AuthContext';
import { Banner } from '../../../ui/Banner';
import { EmptyState } from '../../../ui/EmptyState';
import { LevelAvatar } from '../../../ui/LevelAvatar';
import { ListRow } from '../../../ui/ListRow';
import { SegmentedControl } from '../../../ui/SegmentedControl';
import { useTheme } from '../../../ui/theme';
import { fontFamily } from '../../../ui/tokens';
import { useClubStore } from '../../club/clubStore';
import { getLeaderboard, listSeasons, type LeaderboardRow, type SeasonRow } from '../api';

function formatDelta(n: number): string {
  return n >= 0 ? `+${n}` : `${n}`;
}

export function RankScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { user } = useAuth();
  const clubId = useClubStore((s) => s.activeClubId);
  const clubs = useClubStore((s) => s.clubs);
  const club = clubs.find((c) => c.id === clubId);
  const [rows, setRows] = useState<LeaderboardRow[]>([]);
  const [seasons, setSeasons] = useState<SeasonRow[]>([]);
  const [filter, setFilter] = useState<'all' | 'season'>('all');
  const [error, setError] = useState(false);

  const activeSeason = useMemo(
    () => seasons.find((s) => !s.closed_at) ?? seasons[0] ?? null,
    [seasons],
  );

  const reload = useCallback(async () => {
    if (!clubId) return;
    setError(false);
    const seasonList = await listSeasons(clubId);
    setSeasons(seasonList);
    const open = seasonList.find((s) => !s.closed_at) ?? null;
    const seasonId = filter === 'season' ? open?.id ?? seasonList[0]?.id ?? null : null;
    setRows(await getLeaderboard(clubId, { seasonId }));
  }, [clubId, filter]);

  useEffect(() => {
    void reload().catch(() => setError(true));
  }, [reload]);

  const mine = useMemo(() => rows.find((r) => r.user.id === user?.id) ?? null, [rows, user?.id]);

  if (!clubId) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.colors.bg, justifyContent: 'center' }}>
        <EmptyState message={t('rank.noClub')} actionLabel={t('rank.refresh')} onAction={() => undefined} />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <FlatList
        data={rows}
        keyExtractor={(item) => item.user.id}
        contentContainerStyle={{ padding: theme.space[4], gap: theme.space[2], paddingBottom: theme.space[8] }}
        ListHeaderComponent={
          <View style={{ gap: theme.space[3], marginBottom: theme.space[2] }}>
            <Text
              accessibilityRole="header"
              style={{ fontFamily: fontFamily.bold, fontSize: theme.text.title.fontSize, color: theme.colors.ink }}
            >
              {t('rank.title', { sport: club?.sport === 'golf' ? t('rank.sport.golf') : t('rank.sport.jokgu') })}
            </Text>
            <SegmentedControl
              accessibilityLabel={t('rank.filterSeason')}
              value={filter}
              onChange={(v) => setFilter(v as 'all' | 'season')}
              options={[
                { value: 'all', label: t('rank.filterAll') },
                { value: 'season', label: t('rank.filterSeason') },
              ]}
            />
            {filter === 'season' && activeSeason ? (
              <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>
                {activeSeason.name}
              </Text>
            ) : null}
            {error ? <Banner tone="danger" message={t('rank.error')} /> : null}
            {mine ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('rank.my')}
                onPress={() => router.push(`/rank/member/${mine.user.id}` as Href)}
                style={{
                  padding: theme.space[3],
                  backgroundColor: theme.colors.surface,
                  borderRadius: theme.radius.md,
                  borderWidth: 1,
                  borderColor: theme.colors.line,
                  flexDirection: 'row',
                  gap: theme.space[3],
                  alignItems: 'center',
                }}
              >
                <LevelAvatar label={(mine.user.nickname ?? '?').slice(0, 1)} level={club?.level ?? 1} />
                <View style={{ flex: 1, gap: theme.space[1] }}>
                  <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>{t('rank.my')}</Text>
                  <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>
                    {mine.provisional
                      ? t('rank.provisional', { n: mine.games, min: 10 })
                      : t('rank.myLine', {
                          rank: mine.rank ?? '–',
                          value: Math.round(mine.value),
                          delta: formatDelta(mine.delta_30d),
                        })}
                  </Text>
                </View>
              </Pressable>
            ) : null}
            {rows.length > 0 ? (
              <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>{t('rank.list')}</Text>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          error ? (
            <View />
          ) : (
            <EmptyState
              message={t('rank.empty')}
              actionLabel={t('rank.refresh')}
              onAction={() => void reload().catch(() => setError(true))}
            />
          )
        }
        ListFooterComponent={
          <View style={{ gap: theme.space[2], paddingVertical: theme.space[4] }}>
            <Pressable accessibilityRole="button" onPress={() => router.push('/rank/seasons' as Href)}>
              <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.brandText, textAlign: 'center' }}>
                {t('rank.seasonsTitle')}
              </Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => router.push('/rank/how-it-works' as Href)}>
              <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.brandText, textAlign: 'center' }}>
                {t('rank.howItWorks')}
              </Text>
            </Pressable>
          </View>
        }
        renderItem={({ item }) => {
          const rankLabel = item.provisional ? '–' : String(item.rank ?? '–');
          return (
            <ListRow
              title={`${rankLabel}  ${item.user.nickname ?? ''}`}
              subtitle={
                item.provisional
                  ? t('rank.provisional', { n: item.games, min: 10 })
                  : t('rank.rowMeta', {
                      games: item.games,
                      value: Math.round(item.value),
                      delta: formatDelta(item.delta_30d),
                    })
              }
              value={String(Math.round(item.value))}
              onPress={() => router.push(`/rank/member/${item.user.id}` as Href)}
              accessibilityLabel={item.user.nickname ?? item.user.id}
            />
          );
        }}
      />
    </View>
  );
}
