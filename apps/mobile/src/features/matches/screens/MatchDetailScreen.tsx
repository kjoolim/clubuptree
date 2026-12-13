import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, TextInput, View } from 'react-native';

import { useAuth } from '../../../lib/auth/AuthContext';
import { deviceTimeZone, formatDateTimeLabel } from '../../../lib/datetime';
import { Banner } from '../../../ui/Banner';
import { BottomActionBar } from '../../../ui/BottomActionBar';
import { ScrollScreen } from '../../../ui/ScrollScreen';
import { useTheme } from '../../../ui/theme';
import { fontFamily } from '../../../ui/tokens';
import { listClubMembers } from '../../club/membersApi';
import { useClubStore } from '../../club/clubStore';
import {
  confirmMatch,
  disputeMatch,
  editConfirmedMatch,
  getGolfRound,
  getMatch,
  getOpenDispute,
  listGolfScores,
  listJokguSets,
  listMatchParticipants,
  voidMatch,
  type GolfRoundRow,
  type GolfScoreRow,
  type JokguSet,
  type MatchParticipant,
  type MatchRow,
} from '../api';
import { golfKindLabel, golfRoundTitle, golfScoreLines } from '../matchDetailView';

export function MatchDetailScreen() {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const clubs = useClubStore((s) => s.clubs);
  const [match, setMatch] = useState<MatchRow | null>(null);
  const [parts, setParts] = useState<MatchParticipant[]>([]);
  const [sets, setSets] = useState<JokguSet[]>([]);
  const [golfRound, setGolfRound] = useState<GolfRoundRow | null>(null);
  const [golfScores, setGolfScores] = useState<GolfScoreRow[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [reason, setReason] = useState('');
  const [showDispute, setShowDispute] = useState(false);
  const [mode, setMode] = useState<'none' | 'edit' | 'void'>('none');
  const [set1, setSet1] = useState('');
  const [set2, setSet2] = useState('');
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [openDisputeId, setOpenDisputeId] = useState<string | null>(null);

  const club = clubs.find((c) => c.id === match?.club_id);
  const isAdmin = club?.role === 'owner' || club?.role === 'admin';
  const isGolf = match?.sport === 'golf';
  const locale = i18n.language ?? 'ko';
  const tz = deviceTimeZone();

  const reload = useCallback(async () => {
    if (!id) return;
    const m = await getMatch(id);
    const golf = m.sport === 'golf';
    const [p, s, d, round, scores, members] = await Promise.all([
      listMatchParticipants(id),
      golf ? Promise.resolve([] as JokguSet[]) : listJokguSets(id),
      getOpenDispute(id),
      golf ? getGolfRound(id) : Promise.resolve(null),
      golf ? listGolfScores(id) : Promise.resolve([] as GolfScoreRow[]),
      listClubMembers(m.club_id),
    ]);
    setMatch(m);
    setParts(p);
    setSets(s);
    setOpenDisputeId(d?.id ?? null);
    setGolfRound(round);
    setGolfScores(scores);
    setNames(Object.fromEntries(members.map((x) => [x.user_id, x.name])));
    const first = s[0];
    const second = s[1];
    if (first && second) {
      setSet1(`${first.side1}-${first.side2}`);
      setSet2(`${second.side1}-${second.side2}`);
    }
  }, [id]);

  useEffect(() => {
    void reload().catch(() => setError(true));
  }, [reload]);

  const mySide = useMemo(
    () => parts.find((p) => p.user_id === user?.id)?.side ?? null,
    [parts, user?.id],
  );
  const enteredSide = useMemo(
    () => parts.find((p) => p.user_id === match?.entered_by)?.side ?? null,
    [parts, match?.entered_by],
  );
  const canConfirm =
    match?.status === 'pending' &&
    mySide != null &&
    match.entered_by !== user?.id &&
    (enteredSide == null || mySide !== enteredSide);

  const side1 = parts.filter((p) => p.side === 1);
  const side2 = parts.filter((p) => p.side === 2);
  const wins1 = sets.filter((s) => s.side1 > s.side2).length;
  const wins2 = sets.filter((s) => s.side2 > s.side1).length;
  const playedLabel = match ? formatDateTimeLabel(match.played_at, tz, locale) : '';
  const tr = (key: string, opts?: Record<string, unknown>) => t(key, opts ?? {});
  const golfLines =
    golfRound != null
      ? golfScoreLines(golfScores, { me: user?.id, names, par: golfRound.par, t: tr })
      : [];

  function parseSet(raw: string): { s1: number; s2: number } | null {
    const m = raw.trim().match(/^(\d+)\s*[-:]\s*(\d+)$/);
    if (!m) return null;
    return { s1: Number(m[1]), s2: Number(m[2]) };
  }

  async function onConfirm() {
    if (!id) return;
    setBusy(true);
    setError(false);
    try {
      await confirmMatch(id);
      await reload();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  async function onDispute() {
    if (!id || !reason.trim()) return;
    setBusy(true);
    setError(false);
    try {
      await disputeMatch(id, reason.trim());
      setShowDispute(false);
      await reload();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  async function onSaveEdit() {
    if (!id || !reason.trim()) return;
    const a = parseSet(set1);
    const b = parseSet(set2);
    if (!a || !b) {
      setError(true);
      return;
    }
    setBusy(true);
    setError(false);
    try {
      await editConfirmedMatch(id, { sets: [a, b] }, reason.trim());
      setMode('none');
      setReason('');
      await reload();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  async function onVoid() {
    if (!id || !reason.trim()) return;
    setBusy(true);
    setError(false);
    try {
      await voidMatch(id, reason.trim());
      setMode('none');
      setReason('');
      await reload();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  const statusLabel =
    match?.status === 'pending'
      ? t('record.waitingNoAuto')
      : match?.status === 'confirmed'
        ? t('record.confirmed')
        : match?.status === 'disputed'
          ? t('record.disputed')
          : match?.status === 'void'
            ? t('match.dispute.voided')
            : (match?.status ?? '');

  const footer =
    canConfirm && !showDispute && mode === 'none' ? (
      <BottomActionBar
        actions={[
          { label: t('record.confirm'), onPress: () => void onConfirm(), variant: 'primary' },
          { label: t('record.dispute'), onPress: () => setShowDispute(true), variant: 'danger-text' },
        ]}
      />
    ) : isAdmin && match?.status === 'confirmed' && mode === 'none' && !showDispute && !isGolf ? (
      <BottomActionBar
        actions={[
          { label: t('match.detail.edit'), onPress: () => setMode('edit'), variant: 'secondary' },
          { label: t('match.detail.void'), onPress: () => setMode('void'), variant: 'danger-text' },
        ]}
      />
    ) : isAdmin && match?.status === 'confirmed' && mode === 'none' && !showDispute && isGolf ? (
      <BottomActionBar
        actions={[{ label: t('match.detail.void'), onPress: () => setMode('void'), variant: 'danger-text' }]}
      />
    ) : null;

  if (!match) {
    return (
      <ScrollScreen title={t('match.detail.title')} backLabel={t('match.detail.back')} fallbackHref="/record">
        {error ? <Banner tone="danger" message={t('match.detail.error')} /> : null}
      </ScrollScreen>
    );
  }

  return (
    <ScrollScreen
      title={t('match.detail.title')}
      backLabel={t('match.detail.back')}
      fallbackHref="/record"
      footer={
        <>
          {footer}
          {busy ? (
            <Text style={{ textAlign: 'center', color: theme.colors.inkMuted, padding: theme.space[2] }}>
              …
            </Text>
          ) : null}
        </>
      }
    >
      {error ? <Banner tone="danger" message={t('match.detail.error')} /> : null}
      <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>{playedLabel}</Text>

      {isGolf ? (
        <View style={{ gap: theme.space[2] }}>
          {golfRound ? (
            <>
              <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.inkMuted }}>
                {golfKindLabel(golfRound.round_kind, tr)}
              </Text>
              <Text
                accessibilityRole="header"
                style={{ fontFamily: fontFamily.bold, fontSize: theme.text.title.fontSize, color: theme.colors.ink }}
              >
                {golfRoundTitle(golfRound, tr)}
              </Text>
            </>
          ) : (
            <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>
              {t('record.golfRow')}
            </Text>
          )}
          <View style={{ gap: theme.space[1] }}>
            {golfLines.map((line) => (
              <Text
                key={line.userId}
                accessibilityLabel={t('match.detail.golfScoreLabel', {
                  name: line.name,
                  gross: line.gross,
                  vsPar: line.vsPar,
                })}
                style={{ fontFamily: fontFamily.regular, color: theme.colors.ink }}
              >
                {t('match.detail.golfScore', {
                  name: line.name,
                  gross: line.gross,
                  vsPar: line.vsPar,
                })}
              </Text>
            ))}
          </View>
        </View>
      ) : (
        <View style={{ gap: theme.space[2] }}>
          <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>
            {t('match.detail.score', { a: wins1, b: wins2 })}
          </Text>
          <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>
            {t('match.detail.side', { n: 1, count: side1.length })} ·{' '}
            {t('match.detail.side', { n: 2, count: side2.length })}
          </Text>
          <View style={{ gap: theme.space[1] }}>
            {sets.map((s) => (
              <Text key={s.set_no} style={{ fontFamily: fontFamily.regular, color: theme.colors.ink }}>
                {t('match.detail.setRow', { n: s.set_no, s1: s.side1, s2: s.side2 })}
              </Text>
            ))}
          </View>
        </View>
      )}

      <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>{statusLabel}</Text>
      {match.status === 'disputed' && openDisputeId ? (
        <Pressable onPress={() => router.push(`/match/${id}/dispute` as Href)}>
          <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.brandText }}>
            {t('match.detail.openDispute')}
          </Text>
        </Pressable>
      ) : null}

      {showDispute || mode !== 'none' ? (
        <View style={{ gap: theme.space[2] }}>
          {mode === 'edit' ? (
            <>
              <TextInput
                accessibilityLabel={t('match.detail.set1')}
                value={set1}
                onChangeText={setSet1}
                placeholder={t('match.detail.set1')}
                placeholderTextColor={theme.colors.inkMuted}
                style={{
                  minHeight: theme.size.touchMin,
                  borderWidth: 1,
                  borderColor: theme.colors.lineStrong,
                  borderRadius: theme.radius.sm,
                  paddingHorizontal: theme.space[3],
                  fontFamily: fontFamily.regular,
                  color: theme.colors.ink,
                }}
              />
              <TextInput
                accessibilityLabel={t('match.detail.set2')}
                value={set2}
                onChangeText={setSet2}
                placeholder={t('match.detail.set2')}
                placeholderTextColor={theme.colors.inkMuted}
                style={{
                  minHeight: theme.size.touchMin,
                  borderWidth: 1,
                  borderColor: theme.colors.lineStrong,
                  borderRadius: theme.radius.sm,
                  paddingHorizontal: theme.space[3],
                  fontFamily: fontFamily.regular,
                  color: theme.colors.ink,
                }}
              />
            </>
          ) : null}
          <TextInput
            accessibilityLabel={
              mode === 'void'
                ? t('match.detail.voidReason')
                : mode === 'edit'
                  ? t('match.detail.editReason')
                  : t('match.detail.reason')
            }
            value={reason}
            onChangeText={setReason}
            placeholder={
              mode === 'void'
                ? t('match.detail.voidReason')
                : mode === 'edit'
                  ? t('match.detail.editReason')
                  : t('match.detail.reason')
            }
            placeholderTextColor={theme.colors.inkMuted}
            style={{
              minHeight: theme.size.touchMin,
              borderWidth: 1,
              borderColor: theme.colors.lineStrong,
              borderRadius: theme.radius.sm,
              paddingHorizontal: theme.space[3],
              fontFamily: fontFamily.regular,
              color: theme.colors.ink,
            }}
          />
          <BottomActionBar
            actions={
              mode === 'edit'
                ? [
                    { label: t('match.detail.saveEdit'), onPress: () => void onSaveEdit(), variant: 'primary' },
                    { label: t('match.detail.cancel'), onPress: () => setMode('none'), variant: 'secondary' },
                  ]
                : mode === 'void'
                  ? [
                      { label: t('match.detail.confirmVoid'), onPress: () => void onVoid(), variant: 'primary' },
                      { label: t('match.detail.cancel'), onPress: () => setMode('none'), variant: 'secondary' },
                    ]
                  : [
                      { label: t('match.detail.submitDispute'), onPress: () => void onDispute(), variant: 'primary' },
                      { label: t('match.detail.cancel'), onPress: () => setShowDispute(false), variant: 'secondary' },
                    ]
            }
          />
        </View>
      ) : null}
    </ScrollScreen>
  );
}
