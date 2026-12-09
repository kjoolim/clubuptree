import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Share, Text, View } from 'react-native';

import { Banner } from '../../../ui/Banner';
import { BottomActionBar } from '../../../ui/BottomActionBar';
import { SegmentedControl } from '../../../ui/SegmentedControl';
import { useTheme } from '../../../ui/theme';
import { fontFamily } from '../../../ui/tokens';
import { getEventDetail } from '../../events/rsvpApi';
import { getTournamentStandings, type TournamentStandingRow } from '../api';

export function TournamentStandingsScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [mode, setMode] = useState<'gross' | 'net'>('gross');
  const [title, setTitle] = useState('');
  const [rows, setRows] = useState<TournamentStandingRow[]>([]);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    if (!id) return;
    setBusy(true);
    setError(false);
    try {
      const [detail, standings] = await Promise.all([
        getEventDetail(id),
        getTournamentStandings(id, mode),
      ]);
      setTitle(detail.event.title);
      setRows(standings);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }, [id, mode]);

  useEffect(() => {
    void reload();
  }, [reload]);

  async function shareResults() {
    if (!rows.length) return;
    const lines = rows.map((r) => {
      const score = mode === 'gross' ? r.gross : r.net;
      const extra =
        mode === 'net'
          ? ` (${t('tournament.standings.grossShort', { n: r.gross })}, HDCP ${r.handicap})`
          : '';
      return `${r.rank}. ${r.name} — ${score}${extra}`;
    });
    const body = [title, t(`tournament.standings.mode.${mode}`), ...lines].join('\n');
    await Share.share({ message: body, title: t('tournament.standings.shareTitle') });
    // TODO(T-052): 이미지 결과 카드(FR-B07) — share-card 엔드포인트 연동
    // TODO(T-052): hook_tournament_results / 명예의 전당 피드 반영
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <FlatList
        contentContainerStyle={{ padding: theme.space[4], gap: theme.space[2], paddingBottom: 120 }}
        data={rows}
        keyExtractor={(item) => item.user_id}
        ListHeaderComponent={
          <View style={{ gap: theme.space[3], marginBottom: theme.space[2] }}>
            <Text accessibilityRole="header" style={{ fontFamily: fontFamily.bold, fontSize: theme.text.title.fontSize, color: theme.colors.ink }}>
              {title || t('tournament.standings.title')}
            </Text>
            <SegmentedControl
              value={mode}
              onChange={(v) => setMode(v as 'gross' | 'net')}
              options={[
                { value: 'gross', label: t('tournament.standings.mode.gross') },
                { value: 'net', label: t('tournament.standings.mode.net') },
              ]}
            />
            {error ? <Banner tone="danger" message={t('tournament.standings.error')} /> : null}
            <View style={{ flexDirection: 'row', paddingVertical: theme.space[2], borderBottomWidth: 1, borderColor: theme.colors.line }}>
              <Text style={{ width: 40, fontFamily: fontFamily.semibold, color: theme.colors.inkMuted }}>#</Text>
              <Text style={{ flex: 1, fontFamily: fontFamily.semibold, color: theme.colors.inkMuted }}>{t('tournament.standings.colName')}</Text>
              <Text style={{ width: 48, textAlign: 'right', fontFamily: fontFamily.semibold, color: theme.colors.inkMuted }}>
                {mode === 'gross' ? t('tournament.standings.colGross') : t('tournament.standings.colNet')}
              </Text>
            </View>
          </View>
        }
        renderItem={({ item }) => (
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: theme.space[2] }}>
            <Text style={{ width: 40, fontFamily: fontFamily.semibold, color: theme.colors.ink }}>{item.rank}</Text>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.ink }}>{item.name}</Text>
              {mode === 'net' && item.handicap_metric ? (
                <Text style={{ fontFamily: fontFamily.regular, fontSize: theme.text.caption.fontSize, color: theme.colors.inkMuted }}>
                  {t('tournament.standings.handicapSource', { metric: item.handicap_metric, value: item.handicap })}
                  {item.handicap_applied?.length
                    ? ` · ${item.handicap_applied.map((a) => `${a.label}(+${a.delta})`).join(', ')}`
                    : ''}
                </Text>
              ) : null}
            </View>
            <Text style={{ width: 48, textAlign: 'right', fontFamily: fontFamily.bold, color: theme.colors.ink }}>
              {mode === 'gross' ? item.gross : item.net}
            </Text>
          </View>
        )}
        ListEmptyComponent={
          !busy ? (
            <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>
              {t('tournament.standings.empty')}
            </Text>
          ) : undefined
        }
      />
      <BottomActionBar
        hint={busy ? '…' : undefined}
        actions={[
          {
            label: t('tournament.standings.share'),
            onPress: () => void shareResults(),
            variant: 'secondary',
            disabled: !rows.length || busy,
          },
        ]}
      />
    </View>
  );
}