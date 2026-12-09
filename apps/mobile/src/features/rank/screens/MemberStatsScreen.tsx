import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, Text, View } from 'react-native';

import { Banner } from '../../../ui/Banner';
import { useTheme } from '../../../ui/theme';
import { fontFamily } from '../../../ui/tokens';
import { useClubStore } from '../../club/clubStore';
import { getMemberStats, type MemberStats } from '../api';

function formatPlayedAt(iso: string): string {
  return iso.slice(0, 10);
}

export function MemberStatsScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const clubId = useClubStore((s) => s.activeClubId);
  const clubs = useClubStore((s) => s.clubs);
  const club = clubs.find((c) => c.id === clubId);
  const isGolf = club?.sport === 'golf';
  const [stats, setStats] = useState<MemberStats | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!clubId || !id) return;
    void getMemberStats(clubId, id, isGolf ? 'golf' : 'jokgu')
      .then(setStats)
      .catch(() => setError(true));
  }, [clubId, id, isGolf]);

  const rounds = stats?.stats.recent_rounds ?? [];

  return (
    <ScrollView style={{ flex: 1, backgroundColor: theme.colors.bg }} contentContainerStyle={{ padding: theme.space[4], gap: theme.space[3] }}>
      <Text
        accessibilityRole="header"
        style={{ fontFamily: fontFamily.bold, fontSize: theme.text.title.fontSize, color: theme.colors.ink }}
      >
        {t('rank.member.title')}
      </Text>
      {error ? <Banner tone="danger" message={t('rank.error')} /> : null}
      {stats ? (
        <>
          {isGolf ? (
            <>
              <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>
                {t('rank.member.golfRecord', {
                  avg: stats.stats.avg_gross ?? '–',
                  best: stats.stats.best_gross ?? '–',
                  games: stats.stats.games,
                })}
              </Text>
              <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>
                {t('rank.member.recentRounds')}
              </Text>
              <View style={{ gap: theme.space[1] }}>
                {rounds.length === 0 ? (
                  <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>
                    {t('rank.member.recentRoundsEmpty')}
                  </Text>
                ) : (
                  rounds.map((round) => (
                    <Text
                      key={round.match_id}
                      style={{ fontFamily: fontFamily.regular, color: theme.colors.ink, fontVariant: ['tabular-nums'] }}
                    >
                      {t('rank.member.roundLine', {
                        kind: t(`rank.member.roundKind.${round.round_kind}`),
                        gross: round.gross,
                        date: formatPlayedAt(round.played_at),
                      })}
                    </Text>
                  ))
                )}
              </View>
            </>
          ) : (
            <>
              <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>
                {t('rank.member.record', {
                  wins: stats.stats.wins,
                  losses: stats.stats.losses,
                  rate: Math.round(stats.stats.win_rate * 100),
                })}
              </Text>
              {stats.stats.best_partner ? (
                <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>
                  {t('rank.member.bestPartner', {
                    name: stats.stats.best_partner.nickname ?? '',
                    rate: Math.round(stats.stats.best_partner.win_rate * 100),
                  })}
                </Text>
              ) : null}
            </>
          )}
          <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>{t('rank.member.series')}</Text>
          <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>
            {t('rank.member.seriesCount', { n: stats.rating_series.length })}
          </Text>
          <View style={{ gap: theme.space[1] }}>
            {stats.rating_series.slice(-8).map((point, i) => (
              <Text key={i} style={{ fontFamily: fontFamily.regular, color: theme.colors.ink, fontVariant: ['tabular-nums'] }}>
                {String(point.value ?? '')} ({String(point.delta ?? '')})
              </Text>
            ))}
          </View>
        </>
      ) : null}
    </ScrollView>
  );
}