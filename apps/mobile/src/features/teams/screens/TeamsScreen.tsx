import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, Share, Text, View } from 'react-native';

import { Banner } from '../../../ui/Banner';
import { BottomActionBar } from '../../../ui/BottomActionBar';
import { SegmentedControl } from '../../../ui/SegmentedControl';
import { useTheme } from '../../../ui/theme';
import { fontFamily } from '../../../ui/tokens';
import { getEventDetail } from '../../events/rsvpApi';
import {
  canMakeTeams,
  finalizeTeamSheet,
  invokeTeamsBalance,
  loadTeamSheet,
  saveTeamSheet,
} from '../api';

type Mode = 'auto' | 'manual' | 'draft';

type Player = { user_id: string; name: string; rating: number };

export function TeamsScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [mode, setMode] = useState<Mode>('manual');
  const [title, setTitle] = useState('');
  const [players, setPlayers] = useState<Player[]>([]);
  const [assignment, setAssignment] = useState<Record<string, number | null>>({});
  const [selected, setSelected] = useState<string | null>(null);
  const [teamCount] = useState(2);
  const [sheetId, setSheetId] = useState<string | undefined>();
  const [version, setVersion] = useState(1);
  const [seed, setSeed] = useState<number | undefined>();
  const [allowed, setAllowed] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [presence] = useState<string[]>([]);

  const reload = useCallback(async () => {
    if (!id) return;
    const detail = await getEventDetail(id);
    setTitle(detail.event.title);
    const list: Player[] = detail.going.map((g) => ({
      user_id: g.user_id,
      name: g.name,
      rating: 1500,
    }));
    setPlayers(list);
    const ok = await canMakeTeams(id);
    setAllowed(ok);
    const sheet = await loadTeamSheet(id);
    if (sheet) {
      setSheetId(sheet.id);
      setVersion(sheet.version);
      setMode((sheet.mode as Mode) || 'manual');
      setSeed(sheet.seed ?? undefined);
      const next: Record<string, number | null> = Object.fromEntries(
        list.map((p) => [p.user_id, null]),
      );
      const slots = (sheet.team_slots ?? []) as {
        user_id: string;
        team_no: number;
      }[];
      for (const s of slots) next[s.user_id] = s.team_no;
      setAssignment(next);
    } else {
      setAssignment(Object.fromEntries(list.map((p) => [p.user_id, null])));
    }
  }, [id]);

  useEffect(() => {
    void reload().catch(() => setErrorKey('teams.error'));
  }, [reload]);

  const averages = useMemo(() => {
    const sums = Array.from({ length: teamCount }, () => ({ sum: 0, n: 0 }));
    for (const p of players) {
      const team = assignment[p.user_id];
      if (team == null) continue;
      const bucket = sums[team - 1];
      if (!bucket) continue;
      bucket.sum += p.rating;
      bucket.n += 1;
    }
    return sums.map((s) => (s.n ? s.sum / s.n : 0));
  }, [assignment, players, teamCount]);

  const spread = useMemo(() => {
    const vals = averages.filter((a) => a > 0);
    if (vals.length < 2) return 0;
    return Math.max(...vals) - Math.min(...vals);
  }, [averages]);

  const unassigned = players.filter((p) => assignment[p.user_id] == null);

  function assignTo(teamNo: number) {
    if (!selected) return;
    setAssignment((prev) => ({ ...prev, [selected]: teamNo }));
    setSelected(null);
  }

  async function onAutoBalance(nextSeed?: number) {
    if (!id) return;
    setBusy(true);
    setErrorKey(null);
    try {
      const result = await invokeTeamsBalance({
        event_id: id,
        team_count: teamCount,
        player_ids: players.map((p) => p.user_id),
        seed: nextSeed,
      });
      setSeed(result.seed);
      const next: Record<string, number | null> = {};
      for (const team of result.teams) {
        for (const uid of team.player_ids) next[uid] = team.team_no;
      }
      for (const p of players) {
        if (next[p.user_id] == null) next[p.user_id] = null;
      }
      setAssignment(next);
      setMode('auto');
    } catch {
      setErrorKey('teams.error');
    } finally {
      setBusy(false);
    }
  }

  async function onSaveAndShare() {
    if (!id) return;
    setBusy(true);
    setErrorKey(null);
    try {
      const slots = Object.entries(assignment)
        .filter(([, team]) => team != null)
        .map(([user_id, team_no]) => ({ user_id, team_no: team_no! }));
      const saved = await saveTeamSheet({
        sheet_id: sheetId,
        event_id: id,
        mode,
        team_count: teamCount,
        slots,
        seed,
        expected_version: version,
      });
      setSheetId(saved.sheet_id);
      setVersion(saved.version);
      await finalizeTeamSheet(saved.sheet_id);
      await Share.share({
        message: t('teams.shareMessage', { title, spread: Math.round(spread) }),
      });
    } catch (e) {
      if (e instanceof Error && e.name === 'CONFLICT_VERSION') {
        setErrorKey('teams.conflict');
        await reload().catch(() => undefined);
      } else {
        setErrorKey('teams.error');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <ScrollView contentContainerStyle={{ padding: theme.space[4], gap: theme.space[3], paddingBottom: 140 }}>
        <Text accessibilityRole="header" style={{ fontFamily: fontFamily.bold, fontSize: theme.text.title.fontSize, color: theme.colors.ink }}>
          {t('teams.title', { games: 1 })}
        </Text>
        <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>
          {title} · {t('teams.attending', { count: players.length })}
        </Text>
        {presence.length > 0 ? (
          <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>
            {t('teams.presence', { names: presence.join(', ') })}
          </Text>
        ) : null}
        {!allowed ? <Banner tone="warning" message={t('teams.forbidden')} /> : null}
        {errorKey === 'teams.conflict' ? <Banner tone="warning" message={t('teams.conflict')} /> : null}
        {errorKey === 'teams.error' ? <Banner tone="danger" message={t('teams.error')} /> : null}
        <SegmentedControl
          value={mode}
          onChange={(v) => {
            const next = v as Mode;
            setMode(next);
            if (next === 'auto') void onAutoBalance(seed);
          }}
          options={[
            { value: 'auto', label: t('teams.mode.auto') },
            { value: 'manual', label: t('teams.mode.manual') },
            { value: 'draft', label: t('teams.mode.draft') },
          ]}
        />
        <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>{t('teams.hint')}</Text>
        {Array.from({ length: teamCount }, (_, i) => i + 1).map((teamNo) => {
          const members = players.filter((p) => assignment[p.user_id] === teamNo);
          const avg = averages[teamNo - 1] ?? 0;
          return (
            <View
              key={teamNo}
              style={{
                borderWidth: 1,
                borderColor: theme.colors.line,
                borderRadius: theme.radius.md,
                padding: theme.space[3],
                gap: theme.space[2],
              }}
            >
              <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>
                {t('teams.teamLabel', { n: teamNo })} · {t('teams.avg', { avg: Math.round(avg), count: members.length })}
              </Text>
              {members.map((p) => (
                <Pressable
                  key={p.user_id}
                  accessibilityRole="button"
                  accessibilityLabel={p.name}
                  onPress={() => setSelected(p.user_id)}
                  style={{
                    paddingVertical: theme.space[2],
                    borderBottomWidth: 1,
                    borderBottomColor: theme.colors.line,
                    backgroundColor: selected === p.user_id ? theme.colors.brandSoft : 'transparent',
                  }}
                >
                  <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.ink }}>
                    {p.name} · {p.rating}
                  </Text>
                </Pressable>
              ))}
            </View>
          );
        })}
        <View
          style={{
            borderWidth: 1,
            borderStyle: 'dashed',
            borderColor: theme.colors.line,
            borderRadius: theme.radius.md,
            padding: theme.space[3],
            gap: theme.space[2],
            minHeight: 80,
          }}
        >
          <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>{t('teams.unassigned')}</Text>
          {unassigned.map((p) => (
            <Pressable
              key={p.user_id}
              accessibilityRole="button"
              accessibilityLabel={p.name}
              onPress={() => setSelected(p.user_id)}
              style={{
                paddingVertical: theme.space[2],
                borderWidth: selected === p.user_id ? 2 : 0,
                borderColor: theme.colors.brand,
                backgroundColor: selected === p.user_id ? theme.colors.brandSoft : 'transparent',
                borderRadius: theme.radius.sm,
                paddingHorizontal: theme.space[2],
              }}
            >
              <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.ink }}>
                {p.name} · {p.rating}
              </Text>
            </Pressable>
          ))}
          {selected ? (
            <View style={{ flexDirection: 'row', gap: theme.space[2], flexWrap: 'wrap' }}>
              {Array.from({ length: teamCount }, (_, i) => i + 1).map((teamNo) => (
                <Pressable
                  key={teamNo}
                  accessibilityRole="button"
                  accessibilityLabel={t('teams.moveTo', { n: teamNo })}
                  onPress={() => assignTo(teamNo)}
                  style={{
                    paddingVertical: theme.space[2],
                    paddingHorizontal: theme.space[3],
                    backgroundColor: theme.colors.brandSoft,
                    borderRadius: theme.radius.sm,
                  }}
                >
                  <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.brandText }}>
                    {t('teams.moveTo', { n: teamNo })}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>
        {mode === 'auto' ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('teams.reshuffle')}
            onPress={() => void onAutoBalance(Math.floor(Math.random() * 1_000_000))}
          >
            <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.brandText }}>{t('teams.reshuffle')}</Text>
          </Pressable>
        ) : null}
      </ScrollView>
      <BottomActionBar
        hint={
          spread >= 50
            ? t('teams.balance.warn', { n: Math.round(spread) })
            : t('teams.balance.good', { n: Math.round(spread) })
        }
        actions={[
          {
            label: t('teams.finalize'),
            onPress: () => {
              if (!allowed || busy || unassigned.length > 0) return;
              void onSaveAndShare();
            },
            variant: 'primary',
          },
        ]}
      />
    </View>
  );
}
