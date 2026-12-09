import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import { Banner } from '../../../ui/Banner';
import { BottomActionBar } from '../../../ui/BottomActionBar';
import { SegmentedControl } from '../../../ui/SegmentedControl';
import { useTheme } from '../../../ui/theme';
import { fontFamily } from '../../../ui/tokens';
import { useClubStore } from '../../club/clubStore';
import { getEventDetail } from '../../events/rsvpApi';
import { type BulkGolfMatchPayload, listEventGolfScores, submitBulkResults } from '../api';

type Row = { user_id: string; name: string; gross: string };

function defaultPar(holes: 9 | 18) {
  return holes === 18 ? 72 : 36;
}

function parseGross(value: string): number | null {
  if (!value.trim().length) return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return n;
}

export function BulkResultsScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const clubRole = useClubStore((s) => s.clubs.find((c) => c.id === s.activeClubId)?.role);
  const isAdmin = clubRole === 'owner' || clubRole === 'admin';

  const [title, setTitle] = useState('');
  const [rows, setRows] = useState<Row[]>([]);
  const [roundKind, setRoundKind] = useState<'screen' | 'field'>('screen');
  const [courseName, setCourseName] = useState('');
  const [holes, setHoles] = useState<9 | 18>(18);
  const [par, setPar] = useState('72');
  const [busy, setBusy] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [savedCount, setSavedCount] = useState<number | null>(null);

  const reload = useCallback(async () => {
    if (!id) return;
    const detail = await getEventDetail(id);
    setTitle(detail.event.title);
    const base: Row[] = detail.going.map((g) => ({
      user_id: g.user_id,
      name: g.name,
      gross: '',
    }));
    const existing = await listEventGolfScores(id).catch(() => []);
    const byUser = new Map(existing.map((e) => [e.user_id, String(e.gross)]));
    setRows(
      base.map((r) => ({
        ...r,
        gross: byUser.get(r.user_id) ?? r.gross,
      })),
    );
  }, [id]);

  useEffect(() => {
    void reload().catch(() => setErrorKey('load'));
  }, [reload]);

  const entries = useMemo(() => {
    const out: { user_id: string; gross: number }[] = [];
    for (const r of rows) {
      const g = parseGross(r.gross);
      if (g != null) out.push({ user_id: r.user_id, gross: g });
    }
    return out;
  }, [rows]);

  const canSubmit =
    isAdmin &&
    courseName.trim().length > 0 &&
    entries.length > 0 &&
    !busy;

  async function save() {
    if (!id || !canSubmit) return;
    setBusy(true);
    setErrorKey(null);
    setSavedCount(null);
    try {
      const playedAt = new Date().toISOString();
      const parN = Number(par) || defaultPar(holes);
      const matches: BulkGolfMatchPayload[] = entries.map((e) => ({
        played_at: playedAt,
        round_kind: roundKind,
        course_name: courseName.trim(),
        holes,
        par: parN,
        scores: [e],
        idempotency_key: globalThis.crypto?.randomUUID?.() ?? `${id}-${e.user_id}-${Date.now()}`,
      }));
      const ids = await submitBulkResults(id, matches);
      setSavedCount(ids.length);
    } catch (e) {
      const name = e instanceof Error ? e.name : '';
      if (name === 'FORBIDDEN') setErrorKey('forbidden');
      else if (name === 'VALIDATION_FAILED') setErrorKey('validation');
      else setErrorKey('save');
    } finally {
      setBusy(false);
    }
  }

  if (!isAdmin) {
    return (
      <View style={{ flex: 1, padding: theme.space[4], backgroundColor: theme.colors.bg }}>
        <Banner tone="info" message={t('tournament.bulk.adminOnly')} />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <ScrollView contentContainerStyle={{ padding: theme.space[4], gap: theme.space[3], paddingBottom: 120 }}>
        <Text accessibilityRole="header" style={{ fontFamily: fontFamily.bold, fontSize: theme.text.title.fontSize, color: theme.colors.ink }}>
          {title || t('tournament.bulk.title')}
        </Text>
        <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>
          {t('tournament.bulk.hint')}
        </Text>
        {errorKey ? (
          <Banner tone="danger" message={t(`tournament.bulk.error.${errorKey}` as const)} />
        ) : null}
        {savedCount != null ? (
          <Banner tone="success" message={t('tournament.bulk.saved', { count: savedCount })} />
        ) : null}

        <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>{t('tournament.bulk.roundKind')}</Text>
        <SegmentedControl
          value={roundKind}
          onChange={(v) => setRoundKind(v as 'screen' | 'field')}
          options={[
            { value: 'screen', label: t('golf.kind.screen') },
            { value: 'field', label: t('golf.kind.field') },
          ]}
        />

        <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>{t('tournament.bulk.course')}</Text>
        <TextInput
          value={courseName}
          onChangeText={setCourseName}
          placeholder={t('tournament.bulk.coursePlaceholder')}
          style={{
            borderWidth: 1,
            borderColor: theme.colors.line,
            borderRadius: theme.radius.md,
            padding: theme.space[3],
            fontFamily: fontFamily.regular,
            color: theme.colors.ink,
          }}
        />

        <View style={{ flexDirection: 'row', gap: theme.space[3] }}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>{t('tournament.bulk.holes')}</Text>
            <SegmentedControl
              value={String(holes)}
              onChange={(v) => {
                const h = Number(v) as 9 | 18;
                setHoles(h);
                setPar(String(defaultPar(h)));
              }}
              options={[
                { value: '9', label: '9' },
                { value: '18', label: '18' },
              ]}
            />
          </View>
          <View style={{ width: 88 }}>
            <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>{t('tournament.bulk.par')}</Text>
            <TextInput
              value={par}
              onChangeText={setPar}
              keyboardType="number-pad"
              style={{
                borderWidth: 1,
                borderColor: theme.colors.line,
                borderRadius: theme.radius.md,
                padding: theme.space[3],
                fontFamily: fontFamily.regular,
                color: theme.colors.ink,
              }}
            />
          </View>
        </View>

        <View style={{ flexDirection: 'row', borderBottomWidth: 1, borderColor: theme.colors.line, paddingBottom: theme.space[2] }}>
          <Text style={{ flex: 1, fontFamily: fontFamily.semibold, color: theme.colors.inkMuted }}>{t('tournament.bulk.colName')}</Text>
          <Text style={{ width: 72, textAlign: 'right', fontFamily: fontFamily.semibold, color: theme.colors.inkMuted }}>
            {t('tournament.bulk.colGross')}
          </Text>
        </View>
        {rows.map((row) => (
          <View key={row.user_id} style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[2] }}>
            <Text style={{ flex: 1, fontFamily: fontFamily.regular, color: theme.colors.ink }}>{row.name}</Text>
            <TextInput
              value={row.gross}
              onChangeText={(v) =>
                setRows((prev) => prev.map((r) => (r.user_id === row.user_id ? { ...r, gross: v } : r)))
              }
              keyboardType="number-pad"
              placeholder="—"
              style={{
                width: 72,
                textAlign: 'right',
                borderWidth: 1,
                borderColor: theme.colors.line,
                borderRadius: theme.radius.sm,
                paddingVertical: theme.space[2],
                paddingHorizontal: theme.space[2],
                fontFamily: fontFamily.semibold,
                color: theme.colors.ink,
              }}
            />
          </View>
        ))}

        {id ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push(`/tournament/${id}` as Href)}
          >
            <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.brandText }}>
              {t('tournament.bulk.viewStandings')}
            </Text>
          </Pressable>
        ) : null}
      </ScrollView>
      <BottomActionBar
        hint={busy ? '…' : undefined}
        actions={[
          {
            label: t('tournament.bulk.submit'),
            onPress: () => void save(),
            variant: 'primary',
            disabled: !canSubmit,
          },
        ]}
      />
    </View>
  );
}