import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import { useAuth } from '../../../lib/auth/AuthContext';
import { keyValueStore } from '../../../lib/platform/keyValueStore';
import { Banner } from '../../../ui/Banner';
import { BottomActionBar } from '../../../ui/BottomActionBar';
import { Card } from '../../../ui/Card';
import { Chip } from '../../../ui/Chip';
import { SegmentedControl } from '../../../ui/SegmentedControl';
import { Toggle } from '../../../ui/Toggle';
import { useTheme } from '../../../ui/theme';
import { fontFamily } from '../../../ui/tokens';
import { listClubMembers } from '../../club/membersApi';
import { useClubStore } from '../../club/clubStore';
import { submitGolfRound } from '../api';

const MAX_COMPANIONS = 3;
const MAX_RECENT_COURSES = 5;
const PAD_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'clear', '0', 'hole'] as const;

type Member = { user_id: string; name: string };
type GrossMap = Record<string, string>;
type HoleMap = Record<string, number[]>;

function coursesKey(clubId: string) {
  return `golf:recent-courses:${clubId}`;
}

function companionsKey(clubId: string) {
  return `golf:recent-companions:${clubId}`;
}

function defaultPar(holes: 9 | 18) {
  return holes === 18 ? 72 : 36;
}

function parseGross(value: string): number | null {
  if (!value.length) return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return n;
}

export function GolfInputScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { user } = useAuth();
  const { eventId } = useLocalSearchParams<{ eventId?: string }>();
  const clubId = useClubStore((s) => s.activeClubId);

  const [roundKind, setRoundKind] = useState<'screen' | 'field'>('screen');
  const [courseName, setCourseName] = useState('');
  const [recentCourses, setRecentCourses] = useState<string[]>([]);
  const [holes, setHoles] = useState<9 | 18>(18);
  const [par, setPar] = useState('72');
  const [members, setMembers] = useState<Member[]>([]);
  const [recentCompanionIds, setRecentCompanionIds] = useState<string[]>([]);
  const [companions, setCompanions] = useState<string[]>([]);
  const [grossByUser, setGrossByUser] = useState<GrossMap>({});
  const [activeScoreUser, setActiveScoreUser] = useState<string | null>(null);
  const [holeByUser, setHoleByUser] = useState<HoleMap>({});
  const [showHoles, setShowHoles] = useState(false);
  const [mulligan, setMulligan] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedId, setSubmittedId] = useState<string | null>(null);

  const myId = user?.id ?? null;

  const loadMeta = useCallback(async () => {
    if (!clubId) return;
    const [courseRaw, companionRaw, memberRows] = await Promise.all([
      keyValueStore.getItem(coursesKey(clubId)),
      keyValueStore.getItem(companionsKey(clubId)),
      listClubMembers(clubId).catch(() => []),
    ]);
    setRecentCourses(courseRaw ? (JSON.parse(courseRaw) as string[]) : []);
    setRecentCompanionIds(companionRaw ? (JSON.parse(companionRaw) as string[]) : []);
    setMembers(memberRows.map((m) => ({ user_id: m.user_id, name: m.name })));
  }, [clubId]);

  useEffect(() => {
    void loadMeta();
  }, [loadMeta]);

  useEffect(() => {
    if (myId && activeScoreUser == null) setActiveScoreUser(myId);
  }, [myId, activeScoreUser]);

  useEffect(() => {
    setPar(String(defaultPar(holes)));
  }, [holes]);

  const memberName = useMemo(() => {
    const map = Object.fromEntries(members.map((m) => [m.user_id, m.name]));
    return (id: string) => map[id] ?? id.slice(0, 8);
  }, [members]);

  const scoreTargets = useMemo(() => {
    const ids = myId ? [myId, ...companions] : companions;
    return ids;
  }, [myId, companions]);

  const activeGross = activeScoreUser ? (grossByUser[activeScoreUser] ?? '') : '';

  const vsPar = useMemo(() => {
    const g = parseGross(activeGross);
    const p = Number(par);
    if (g == null || !Number.isFinite(p)) return null;
    const diff = g - p;
    if (diff === 0) return t('match.golf.evenPar');
    const sign = diff > 0 ? '+' : '';
    return t('match.golf.vsPar', { sign, n: diff });
  }, [activeGross, par, t]);

  const grossInvalid = useMemo(() => {
    const g = parseGross(activeGross);
    return g != null && (g < 18 || g > 200);
  }, [activeGross]);

  const validation = useMemo(() => {
    if (!clubId || !myId) return { ok: false, reason: 'noClub' as const };
    if (!courseName.trim()) return { ok: false, reason: 'course' as const };
    const p = Number(par);
    if (!Number.isFinite(p) || p < 27 || p > 80) return { ok: false, reason: 'par' as const };
    for (const uid of scoreTargets) {
      const g = parseGross(grossByUser[uid] ?? '');
      if (g == null || g < 18 || g > 200) return { ok: false, reason: 'gross' as const };
    }
    return { ok: true as const };
  }, [clubId, myId, courseName, par, scoreTargets, grossByUser]);

  const companionCandidates = useMemo(() => {
    const chosen = new Set(companions);
    const recent = recentCompanionIds
      .filter((id) => id !== myId && !chosen.has(id) && members.some((m) => m.user_id === id))
      .map((id) => members.find((m) => m.user_id === id)!);
    const rest = members.filter((m) => m.user_id !== myId && !chosen.has(m.user_id));
    const seen = new Set<string>();
    const ordered: Member[] = [];
    for (const m of [...recent, ...rest]) {
      if (seen.has(m.user_id)) continue;
      seen.add(m.user_id);
      ordered.push(m);
    }
    return ordered;
  }, [companions, members, myId, recentCompanionIds]);

  function addCompanion() {
    if (companions.length >= MAX_COMPANIONS) return;
    const next = companionCandidates[0];
    if (!next) return;
    setCompanions((prev) => [...prev, next.user_id]);
    setActiveScoreUser(next.user_id);
  }

  function onPadKey(key: (typeof PAD_KEYS)[number]) {
    if (!activeScoreUser) return;
    if (key === 'hole') {
      setShowHoles((v) => !v);
      return;
    }
    if (key === 'clear') {
      setGrossByUser((prev) => ({ ...prev, [activeScoreUser]: '' }));
      return;
    }
    setGrossByUser((prev) => {
      const cur = prev[activeScoreUser] ?? '';
      if (cur.length >= 3) return prev;
      return { ...prev, [activeScoreUser]: `${cur}${key}` };
    });
  }

  function bumpHole(userId: string, index: number, delta: number) {
    setHoleByUser((prev) => {
      const row = [...(prev[userId] ?? Array.from({ length: holes }, () => 0))];
      row[index] = Math.max(0, (row[index] ?? 0) + delta);
      return { ...prev, [userId]: row };
    });
  }

  useEffect(() => {
    if (!showHoles || !activeScoreUser) return;
    const row = holeByUser[activeScoreUser];
    if (!row?.length) return;
    const sum = row.reduce((a, b) => a + b, 0);
    if (sum > 0) setGrossByUser((prev) => ({ ...prev, [activeScoreUser]: String(sum) }));
  }, [holeByUser, showHoles, activeScoreUser, holes]);

  async function persistRecent() {
    if (!clubId) return;
    const course = courseName.trim();
    if (course) {
      const nextCourses = [course, ...recentCourses.filter((c) => c !== course)].slice(0, MAX_RECENT_COURSES);
      setRecentCourses(nextCourses);
      await keyValueStore.setItem(coursesKey(clubId), JSON.stringify(nextCourses));
    }
    const nextCompanions = [
      ...companions,
      ...recentCompanionIds.filter((id) => !companions.includes(id)),
    ].slice(0, 10);
    setRecentCompanionIds(nextCompanions);
    await keyValueStore.setItem(companionsKey(clubId), JSON.stringify(nextCompanions));
  }

  async function onSave() {
    if (!clubId || !myId || !validation.ok) return;
    setBusy(true);
    setError(null);
    try {
      const key = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}`;
      const scores = scoreTargets.map((user_id) => {
        const gross = parseGross(grossByUser[user_id] ?? '')!;
        const hole_scores = holeByUser[user_id];
        const hasHoles = hole_scores?.some((n) => n > 0);
        return {
          user_id,
          gross,
          ...(hasHoles ? { hole_scores } : {}),
          ...(user_id === myId && mulligan ? { mulligans_used: 1 } : {}),
        };
      });
      const matchId = await submitGolfRound({
        club_id: clubId,
        event_id: eventId,
        round_kind: roundKind,
        course_name: courseName.trim(),
        holes,
        par: Number(par),
        scores,
        local_rules_applied: mulligan ? [{ rule_id: 'mulligan', value: true }] : [],
        idempotency_key: key,
      });
      await persistRecent();
      setSubmittedId(matchId);
    } catch (e) {
      if (e instanceof Error && e.name === 'VALIDATION_FAILED') {
        setError(t('match.golf.validationFailed'));
      } else {
        setError(t('match.golf.error'));
      }
    } finally {
      setBusy(false);
    }
  }

  const inputStyle = {
    borderWidth: 1,
    borderColor: theme.colors.lineStrong,
    backgroundColor: theme.colors.surface,
    color: theme.colors.ink,
    fontFamily: fontFamily.regular,
    minHeight: theme.size.touchMin,
    borderRadius: theme.radius.md,
    paddingHorizontal: theme.space[3],
  } as const;

  if (submittedId) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.colors.bg, padding: theme.space[4], gap: theme.space[3] }}>
        <Text accessibilityRole="header" style={{ fontFamily: fontFamily.bold, fontSize: theme.text.title.fontSize, color: theme.colors.ink }}>
          {t('match.golf.pendingTitle')}
        </Text>
        <Banner tone="info" message={t('match.golf.pendingBody')} />
        <BottomActionBar
          actions={[
            { label: t('match.golf.viewMatch'), onPress: () => router.replace(`/match/${submittedId}`), variant: 'primary' },
            { label: t('match.golf.backToRecord'), onPress: () => router.replace('/record'), variant: 'secondary' },
          ]}
        />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <ScrollView
        contentContainerStyle={{ padding: theme.space[4], gap: theme.space[3], paddingBottom: theme.space[8] * 4 }}
        keyboardShouldPersistTaps="handled"
      >
        <Text accessibilityRole="header" style={{ fontFamily: fontFamily.bold, fontSize: theme.text.title.fontSize, color: theme.colors.ink }}>
          {t('match.golf.title')}
        </Text>
        <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>{t('match.golf.ruleBanner')}</Text>
        {error ? <Banner tone="danger" message={error} /> : null}
        {!validation.ok && validation.reason !== 'noClub' ? (
          <Banner tone="warning" message={t(`match.golf.reason.${validation.reason}`)} />
        ) : null}

        <SegmentedControl
          accessibilityLabel={t('match.golf.roundKind')}
          value={roundKind}
          onChange={(v) => setRoundKind(v as 'screen' | 'field')}
          options={[
            { value: 'screen', label: t('match.golf.kind.screen') },
            { value: 'field', label: t('match.golf.kind.field') },
          ]}
        />

        <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>{t('match.golf.course')}</Text>
        <TextInput
          value={courseName}
          onChangeText={setCourseName}
          accessibilityLabel={t('match.golf.course')}
          placeholder={t('match.golf.coursePlaceholder')}
          placeholderTextColor={theme.colors.inkMuted}
          style={inputStyle}
        />
        {recentCourses.length > 0 ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}>
            {recentCourses.map((c) => (
              <Chip key={c} label={c} selected={courseName === c} onPress={() => setCourseName(c)} />
            ))}
          </View>
        ) : null}

        <SegmentedControl
          accessibilityLabel={t('match.golf.holesLabel')}
          value={String(holes)}
          onChange={(v) => setHoles(Number(v) as 9 | 18)}
          options={[
            { value: '18', label: t('match.golf.holes.18') },
            { value: '9', label: t('match.golf.holes.9') },
          ]}
        />

        <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>{t('match.golf.par')}</Text>
        <TextInput
          value={par}
          onChangeText={setPar}
          accessibilityLabel={t('match.golf.par')}
          keyboardType="number-pad"
          style={inputStyle}
        />

        <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>{t('match.golf.companions')}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}>
          {myId ? (
            <Chip label={t('match.golf.me')} selected={activeScoreUser === myId} onPress={() => setActiveScoreUser(myId)} />
          ) : null}
          {companions.map((id) => (
            <Chip
              key={id}
              label={memberName(id)}
              selected={activeScoreUser === id}
              onPress={() => setActiveScoreUser(id)}
            />
          ))}
          {companions.length < MAX_COMPANIONS ? (
            <Chip label={t('match.golf.addCompanion')} dashed onPress={addCompanion} />
          ) : null}
        </View>
        {companions.length === 0 ? (
          <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>{t('match.golf.soloHint')}</Text>
        ) : (
          <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>{t('match.golf.companionScoresHint')}</Text>
        )}

        <Card>
          <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.inkMuted }}>{t('match.golf.myScore')}</Text>
          <Text style={{ fontFamily: fontFamily.bold, fontSize: theme.text.display.fontSize, color: theme.colors.ink }}>
            {activeGross || '—'}
          </Text>
          {vsPar ? (
            <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.brandText }}>{vsPar}</Text>
          ) : null}
          {grossInvalid ? (
            <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.danger }}>{t('match.golf.grossRange')}</Text>
          ) : null}
        </Card>

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}>
          {(['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const).map((d) => (
            <Pressable
              key={d}
              accessibilityRole="button"
              accessibilityLabel={d}
              onPress={() => onPadKey(d)}
              style={{
                width: '30%',
                minHeight: theme.size.touchMin,
                borderRadius: theme.radius.md,
                backgroundColor: theme.colors.surface,
                borderWidth: 1,
                borderColor: theme.colors.line,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text style={{ fontFamily: fontFamily.bold, fontSize: theme.text.title.fontSize, color: theme.colors.ink }}>{d}</Text>
            </Pressable>
          ))}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('match.golf.padClear')}
            onPress={() => onPadKey('clear')}
            style={{
              width: '30%',
              minHeight: theme.size.touchMin,
              borderRadius: theme.radius.md,
              backgroundColor: theme.colors.surface,
              borderWidth: 1,
              borderColor: theme.colors.line,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>{t('match.golf.padClear')}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="0"
            onPress={() => onPadKey('0')}
            style={{
              width: '30%',
              minHeight: theme.size.touchMin,
              borderRadius: theme.radius.md,
              backgroundColor: theme.colors.surface,
              borderWidth: 1,
              borderColor: theme.colors.line,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text style={{ fontFamily: fontFamily.bold, fontSize: theme.text.title.fontSize, color: theme.colors.ink }}>0</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('match.golf.padHoles')}
            onPress={() => onPadKey('hole')}
            style={{
              width: '30%',
              minHeight: theme.size.touchMin,
              borderRadius: theme.radius.md,
              backgroundColor: showHoles ? theme.colors.brandSoft : theme.colors.surface,
              borderWidth: 1,
              borderColor: showHoles ? theme.colors.brand : theme.colors.line,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.brandText }}>{t('match.golf.padHoles')}</Text>
          </Pressable>
        </View>

        {showHoles && activeScoreUser ? (
          <View style={{ gap: theme.space[2] }}>
            <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>{t('match.golf.holeByHole')}</Text>
            {Array.from({ length: holes }, (_, i) => (
              <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[2] }}>
                <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.ink, width: 56 }}>
                  {t('match.golf.hole', { n: i + 1 })}
                </Text>
                <Pressable accessibilityRole="button" accessibilityLabel="-" onPress={() => bumpHole(activeScoreUser, i, -1)}>
                  <Text style={{ fontFamily: fontFamily.bold, fontSize: 24, color: theme.colors.brandText }}>−</Text>
                </Pressable>
                <Text style={{ fontFamily: fontFamily.bold, minWidth: 28, textAlign: 'center', color: theme.colors.ink }}>
                  {holeByUser[activeScoreUser]?.[i] ?? 0}
                </Text>
                <Pressable accessibilityRole="button" accessibilityLabel="+" onPress={() => bumpHole(activeScoreUser, i, 1)}>
                  <Text style={{ fontFamily: fontFamily.bold, fontSize: 24, color: theme.colors.brandText }}>+</Text>
                </Pressable>
              </View>
            ))}
          </View>
        ) : null}

        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View style={{ flex: 1, paddingRight: theme.space[2] }}>
            <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.ink }}>{t('match.golf.mulligan')}</Text>
            <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>{t('match.golf.mulliganHint')}</Text>
          </View>
          <Toggle value={mulligan} onValueChange={setMulligan} accessibilityLabel={t('match.golf.mulligan')} />
        </View>
      </ScrollView>

      <BottomActionBar
        hint={
          validation.ok
            ? companions.length > 0
              ? t('match.golf.saveAndRequest')
              : t('match.golf.saveSolo')
            : t('match.golf.fixHint')
        }
        actions={[
          {
            label: busy ? '…' : t('match.golf.saveAndRequest'),
            onPress: () => {
              if (!validation.ok || busy) return;
              void onSave();
            },
            variant: 'primary',
          },
        ]}
      />
    </View>
  );
}