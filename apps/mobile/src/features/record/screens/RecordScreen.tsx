import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Pressable, Text, View } from 'react-native';

import { useAuth } from '../../../lib/auth/AuthContext';
import { Banner } from '../../../ui/Banner';
import { BottomActionBar } from '../../../ui/BottomActionBar';
import { EmptyState } from '../../../ui/EmptyState';
import { useTheme } from '../../../ui/theme';
import { fontFamily } from '../../../ui/tokens';
import { useClubStore } from '../../club/clubStore';
import {
  confirmMatch,
  listClubMatches,
  listMatchParticipants,
  type MatchParticipant,
  type MatchRow,
} from '../../matches/api';
import { needsMyConfirmation } from '../../matches/pending';
import { useBarCountsRefresh } from '../../navigation/useBarCounts';

type Enriched = MatchRow & {
  mySide: number | null;
  enteredSide: number | null;
  setSummary: string;
};

function hoursLeft(iso: string | null): number | null {
  if (!iso) return null;
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return 0;
  return Math.ceil(ms / (1000 * 60 * 60));
}

export function RecordScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { user } = useAuth();
  const clubId = useClubStore((s) => s.activeClubId);
  const clubSport = useClubStore((s) => s.clubs.find((c) => c.id === s.activeClubId)?.sport ?? 'jokgu');
  const [rows, setRows] = useState<Enriched[]>([]);
  const [error, setError] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!clubId || !user?.id) return;
    const matches = await listClubMatches(clubId);
    const enriched: Enriched[] = [];
    for (const m of matches) {
      const parts: MatchParticipant[] = await listMatchParticipants(m.id);
      const mine = parts.find((p) => p.user_id === user.id);
      const entered = parts.find((p) => p.user_id === m.entered_by);
      enriched.push({
        ...m,
        mySide: mine?.side ?? null,
        enteredSide: entered?.side ?? null,
        setSummary: '',
      });
    }
    setRows(enriched);
  }, [clubId, user?.id]);

  useEffect(() => {
    void reload().catch(() => setError(true));
  }, [reload]);

  const pendingForMe = useMemo(
    () =>
      rows.filter((m) =>
        needsMyConfirmation({
          status: m.status,
          enteredBy: m.entered_by,
          mySide: m.mySide,
          enteredSide: m.enteredSide,
          userId: user?.id,
        }),
      ),
    [rows, user?.id],
  );

  const recent = useMemo(() => rows.slice(0, 20), [rows]);

  async function onConfirm(matchId: string) {
    setBusyId(matchId);
    setError(false);
    try {
      await confirmMatch(matchId);
      await reload();
      useBarCountsRefresh.getState().refresh();
    } catch {
      setError(true);
    } finally {
      setBusyId(null);
    }
  }

  function goRecord() {
    router.push(clubSport === 'golf' ? '/match/new/golf' : '/match/new/jokgu');
  }

  if (!clubId) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.colors.bg, justifyContent: 'center' }}>
        <EmptyState
          message={t('record.noClub')}
          actionLabel={t('record.refresh')}
          onAction={() => undefined}
        />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <FlatList
        data={recent}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ padding: theme.space[4], paddingBottom: theme.space[8] * 3, gap: theme.space[3] }}
        ListHeaderComponent={
          <View style={{ gap: theme.space[3], marginBottom: theme.space[2] }}>
            <Text
              accessibilityRole="header"
              style={{ fontFamily: fontFamily.bold, fontSize: theme.text.title.fontSize, color: theme.colors.ink }}
            >
              {t('record.title')}
            </Text>
            {error ? <Banner tone="danger" message={t('record.error')} /> : null}
            {pendingForMe.length > 0 ? (
              <View style={{ gap: theme.space[2] }}>
                <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>
                  {t('record.pending.title', { n: pendingForMe.length })}
                </Text>
                {pendingForMe.map((m) => (
                  <View
                    key={`pending-${m.id}`}
                    style={{
                      padding: theme.space[3],
                      backgroundColor: theme.colors.surface,
                      borderRadius: theme.radius.md,
                      borderWidth: 1,
                      borderColor: theme.colors.line,
                      gap: theme.space[2],
                    }}
                  >
                    <Pressable onPress={() => router.push(`/match/${m.id}`)}>
                      <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>
                        {m.sport === 'golf'
                          ? t('record.golfCard')
                          : t('record.jokguCard', { side: m.mySide ?? 2 })}
                      </Text>
                      <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>
                        {new Date(m.played_at).toLocaleString()}
                      </Text>
                    </Pressable>
                    <View style={{ flexDirection: 'row', gap: theme.space[2] }}>
                      <View style={{ flex: 2 }}>
                        <Pressable
                          accessibilityRole="button"
                          disabled={busyId === m.id}
                          onPress={() => void onConfirm(m.id)}
                          style={{
                            minHeight: theme.size.buttonLg,
                            borderRadius: theme.radius.md,
                            backgroundColor: theme.colors.brand,
                            alignItems: 'center',
                            justifyContent: 'center',
                            opacity: busyId === m.id ? 0.6 : 1,
                          }}
                        >
                          <Text style={{ ...theme.text.label, color: theme.colors.onBrand }}>
                            {t('record.confirm')}
                          </Text>
                        </Pressable>
                      </View>
                      <View style={{ flex: 1, justifyContent: 'center' }}>
                        <Pressable
                          accessibilityRole="button"
                          onPress={() => router.push(`/match/${m.id}`)}
                        >
                          <Text
                            style={{
                              ...theme.text.label,
                              color: theme.colors.danger,
                              textAlign: 'center',
                            }}
                          >
                            {t('record.dispute')}
                          </Text>
                        </Pressable>
                      </View>
                    </View>
                  </View>
                ))}
              </View>
            ) : null}
            <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>
              {t('record.recent')}
            </Text>
          </View>
        }
        ListEmptyComponent={
          <EmptyState
            message={t('record.empty')}
            actionLabel={t('record.firstCta')}
            onAction={goRecord}
          />
        }
        renderItem={({ item }) => {
          const waiting = item.status === 'pending';
          const hours = hoursLeft(item.auto_confirm_at);
          return (
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push(`/match/${item.id}`)}
              style={{
                padding: theme.space[3],
                backgroundColor: theme.colors.surface,
                borderRadius: theme.radius.md,
                borderWidth: 1,
                borderColor: theme.colors.line,
                gap: theme.space[1],
              }}
            >
              <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>
                {item.sport === 'golf' ? t('record.golfRow') : t('record.jokguRow')}
              </Text>
              <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>
                {waiting
                  ? hours == null
                    ? t('record.waitingNoAuto')
                    : t('record.waiting', { hours })
                  : item.status === 'confirmed'
                    ? t('record.confirmed')
                    : item.status === 'disputed'
                      ? t('record.disputed')
                      : item.status}
              </Text>
            </Pressable>
          );
        }}
      />
      <BottomActionBar
        actions={[{ label: t('record.cta'), onPress: goRecord, variant: 'primary' }]}
      />
    </View>
  );
}
