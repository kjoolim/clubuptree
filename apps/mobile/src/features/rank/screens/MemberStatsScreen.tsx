import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, Text, View } from 'react-native';

import { Banner } from '../../../ui/Banner';
import { useTheme } from '../../../ui/theme';
import { fontFamily } from '../../../ui/tokens';
import { useClubStore } from '../../club/clubStore';
import { getMemberStats, type MemberStats } from '../api';

export function MemberStatsScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const clubId = useClubStore((s) => s.activeClubId);
  const [stats, setStats] = useState<MemberStats | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!clubId || !id) return;
    void getMemberStats(clubId, id)
      .then(setStats)
      .catch(() => setError(true));
  }, [clubId, id]);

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
