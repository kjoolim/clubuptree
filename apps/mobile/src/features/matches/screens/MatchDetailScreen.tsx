import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, TextInput, View } from 'react-native';

import { useAuth } from '../../../lib/auth/AuthContext';
import { Banner } from '../../../ui/Banner';
import { BottomActionBar } from '../../../ui/BottomActionBar';
import { useTheme } from '../../../ui/theme';
import { fontFamily } from '../../../ui/tokens';
import {
  confirmMatch,
  disputeMatch,
  getMatch,
  getOpenDispute,
  listJokguSets,
  listMatchParticipants,
  type JokguSet,
  type MatchParticipant,
  type MatchRow,
} from '../api';

export function MatchDetailScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const [match, setMatch] = useState<MatchRow | null>(null);
  const [parts, setParts] = useState<MatchParticipant[]>([]);
  const [sets, setSets] = useState<JokguSet[]>([]);
  const [reason, setReason] = useState('');
  const [showDispute, setShowDispute] = useState(false);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [openDisputeId, setOpenDisputeId] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!id) return;
    const [m, p, s, d] = await Promise.all([
      getMatch(id),
      listMatchParticipants(id),
      listJokguSets(id),
      getOpenDispute(id),
    ]);
    setMatch(m);
    setParts(p);
    setSets(s);
    setOpenDisputeId(d?.id ?? null);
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

  if (!match) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.colors.bg, padding: theme.space[4] }}>
        {error ? <Banner tone="danger" message={t('match.detail.error')} /> : null}
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <View style={{ flex: 1, padding: theme.space[4], gap: theme.space[3] }}>
        <Text
          accessibilityRole="header"
          style={{ fontFamily: fontFamily.bold, fontSize: theme.text.title.fontSize, color: theme.colors.ink }}
        >
          {t('match.detail.title')}
        </Text>
        {error ? <Banner tone="danger" message={t('match.detail.error')} /> : null}
        <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>
          {new Date(match.played_at).toLocaleString()}
        </Text>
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
        <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>
          {match.status === 'pending'
            ? t('record.waitingNoAuto')
            : match.status === 'confirmed'
              ? t('record.confirmed')
              : match.status === 'disputed'
                ? t('record.disputed')
                : match.status}
        </Text>
        {match.status === 'disputed' && openDisputeId ? (
          <Pressable onPress={() => router.push(`/match/${id}/dispute`)}>
            <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.brandText }}>
              {t('match.detail.openDispute')}
            </Text>
          </Pressable>
        ) : null}
        {showDispute ? (
          <View style={{ gap: theme.space[2] }}>
            <TextInput
              accessibilityLabel={t('match.detail.reason')}
              value={reason}
              onChangeText={setReason}
              placeholder={t('match.detail.reason')}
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
              actions={[
                { label: t('match.detail.submitDispute'), onPress: () => void onDispute(), variant: 'primary' },
                { label: t('match.detail.cancel'), onPress: () => setShowDispute(false), variant: 'secondary' },
              ]}
            />
          </View>
        ) : null}
      </View>
      {canConfirm && !showDispute ? (
        <BottomActionBar
          actions={[
            {
              label: t('record.confirm'),
              onPress: () => void onConfirm(),
              variant: 'primary',
            },
            {
              label: t('record.dispute'),
              onPress: () => setShowDispute(true),
              variant: 'danger-text',
            },
          ]}
        />
      ) : null}
      {busy ? (
        <Text style={{ textAlign: 'center', color: theme.colors.inkMuted, padding: theme.space[2] }}>
          …
        </Text>
      ) : null}
    </View>
  );
}
