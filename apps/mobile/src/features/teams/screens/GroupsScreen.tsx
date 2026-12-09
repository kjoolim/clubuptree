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
  type GroupConstraintWire,
  canMakeTeams,
  finalizeTeamSheet,
  invokeGroupsBalance,
  listSavedGroupConstraints,
  loadTeamSheet,
  saveTeamSheet,
} from '../api';

type Mode = 'auto' | 'manual' | 'draft';

type Player = { user_id: string; name: string; handicap: number };

type LocalConstraint =
  | { key: string; type: 'same'; a: string; b: string }
  | { key: string; type: 'diff'; a: string; b: string }
  | { key: string; type: 'fix_team'; player_id: string; team_index: number }
  | { key: string; type: 'captain'; player_id: string };

function toWire(c: LocalConstraint): GroupConstraintWire {
  if (c.type === 'same') return { type: 'same', a: c.a, b: c.b };
  if (c.type === 'diff') return { type: 'diff', a: c.a, b: c.b };
  if (c.type === 'fix_team') {
    return { type: 'fix_team', player_id: c.player_id, team_index: c.team_index };
  }
  return { type: 'captain', player_id: c.player_id };
}

function playerName(players: Player[], id: string) {
  return players.find((p) => p.user_id === id)?.name ?? id.slice(0, 8);
}

export function GroupsScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [mode, setMode] = useState<Mode>('manual');
  const [title, setTitle] = useState('');
  const [players, setPlayers] = useState<Player[]>([]);
  const [assignment, setAssignment] = useState<Record<string, number | null>>({});
  const [captains, setCaptains] = useState<Record<number, string>>({});
  const [selected, setSelected] = useState<string | null>(null);
  const [teamCount, setTeamCount] = useState(3);
  const [sheetId, setSheetId] = useState<string | undefined>();
  const [version, setVersion] = useState(1);
  const [seed, setSeed] = useState<number | undefined>();
  const [allowed, setAllowed] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [constraints, setConstraints] = useState<LocalConstraint[]>([]);
  const [savedPresets, setSavedPresets] = useState<{ id: string; label: string; constraint_def: Record<string, unknown> }[]>([]);

  const reload = useCallback(async () => {
    if (!id) return;
    const detail = await getEventDetail(id);
    setTitle(detail.event.title);
    const list: Player[] = detail.going.map((g) => ({
      user_id: g.user_id,
      name: g.name,
      handicap: 24,
    }));
    setPlayers(list);
    const groups = Math.max(2, Math.min(8, Math.ceil(list.length / 4)));
    setTeamCount(groups);
    const ok = await canMakeTeams(id);
    setAllowed(ok);
    const presets = await listSavedGroupConstraints(detail.event.club_id);
    setSavedPresets(presets);
    const sheet = await loadTeamSheet(id, 'golf_groups');
    if (sheet) {
      setSheetId(sheet.id);
      setVersion(sheet.version);
      setMode((sheet.mode as Mode) || 'manual');
      setSeed(sheet.seed ?? undefined);
      setTeamCount(sheet.team_count ?? groups);
      const next: Record<string, number | null> = Object.fromEntries(
        list.map((p) => [p.user_id, null]),
      );
      const cap: Record<number, string> = {};
      const slots = (sheet.team_slots ?? []) as {
        user_id: string;
        team_no: number;
        is_captain?: boolean;
      }[];
      for (const s of slots) {
        next[s.user_id] = s.team_no;
        if (s.is_captain) cap[s.team_no - 1] = s.user_id;
      }
      setAssignment(next);
      setCaptains(cap);
    } else {
      setAssignment(Object.fromEntries(list.map((p) => [p.user_id, null])));
    }
  }, [id]);

  useEffect(() => {
    void reload().catch(() => setErrorKey('groups.error'));
  }, [reload]);

  const averages = useMemo(() => {
    const sums = Array.from({ length: teamCount }, () => ({ sum: 0, n: 0 }));
    for (const p of players) {
      const team = assignment[p.user_id];
      if (team == null) continue;
      const bucket = sums[team - 1];
      if (!bucket) continue;
      bucket.sum += p.handicap;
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

  function addConstraint(kind: LocalConstraint['type']) {
    if (players.length < 2 && kind !== 'captain' && kind !== 'fix_team') return;
    const key = `${Date.now()}`;
    if (kind === 'same' || kind === 'diff') {
      setConstraints((prev) => [
        ...prev,
        { key, type: kind, a: players[0]!.user_id, b: players[1]!.user_id },
      ]);
    } else if (kind === 'fix_team') {
      setConstraints((prev) => [
        ...prev,
        { key, type: 'fix_team', player_id: players[0]!.user_id, team_index: 0 },
      ]);
    } else {
      setConstraints((prev) => [
        ...prev,
        { key, type: 'captain', player_id: players[0]!.user_id },
      ]);
    }
  }

  function applyPreset(def: Record<string, unknown>) {
    const type = String(def.type ?? '');
    const members = Array.isArray(def.members) ? (def.members as string[]) : [];
    const key = `preset-${Date.now()}`;
    if (type === 'same' && members.length >= 2) {
      setConstraints((prev) => [
        ...prev,
        { key, type: 'same', a: members[0]!, b: members[1]! },
      ]);
    } else if (type === 'diff' && members.length >= 2) {
      setConstraints((prev) => [
        ...prev,
        { key, type: 'diff', a: members[0]!, b: members[1]! },
      ]);
    } else if (type === 'fixed_group' && members[0]) {
      const groupNo = Number(def.group_no ?? 1);
      setConstraints((prev) => [
        ...prev,
        {
          key,
          type: 'fix_team',
          player_id: String(members[0]),
          team_index: Math.max(0, groupNo - 1),
        },
      ]);
    } else if (type === 'captain' && members[0]) {
      setConstraints((prev) => [
        ...prev,
        { key, type: 'captain', player_id: String(members[0]) },
      ]);
    }
  }

  async function onAutoBalance(nextSeed?: number) {
    if (!id) return;
    setBusy(true);
    setErrorKey(null);
    try {
      const result = await invokeGroupsBalance({
        event_id: id,
        group_count: teamCount,
        group_size: 4,
        player_ids: players.map((p) => p.user_id),
        constraints: constraints.map(toWire),
        seed: nextSeed,
      });
      setSeed(result.seed);
      const next: Record<string, number | null> = {};
      const cap: Record<number, string> = {};
      for (const g of result.groups) {
        for (const uid of g.player_ids) next[uid] = g.group_no;
        if (g.captain_id) cap[g.group_no - 1] = g.captain_id;
      }
      for (const p of players) {
        if (next[p.user_id] == null) next[p.user_id] = null;
      }
      setAssignment(next);
      setCaptains(cap);
      setMode('auto');
    } catch (e) {
      if (e instanceof Error && e.name === 'CONSTRAINT_CONFLICT') {
        setErrorKey('groups.constraintConflict');
      } else {
        setErrorKey('groups.error');
      }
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
        .map(([user_id, team_no]) => ({
          user_id,
          team_no: team_no!,
          is_captain: captains[team_no! - 1] === user_id,
        }));
      const saved = await saveTeamSheet({
        sheet_id: sheetId,
        event_id: id,
        kind: 'golf_groups',
        mode,
        team_count: teamCount,
        slots,
        constraints: constraints.map(toWire),
        seed,
        expected_version: version,
      });
      setSheetId(saved.sheet_id);
      setVersion(saved.version);
      await finalizeTeamSheet(saved.sheet_id);
      await Share.share({
        message: t('groups.shareMessage', { title, spread: Math.round(spread * 10) / 10 }),
      });
    } catch (e) {
      if (e instanceof Error && e.name === 'CONFLICT_VERSION') {
        setErrorKey('groups.conflict');
        await reload().catch(() => undefined);
      } else {
        setErrorKey('groups.error');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <ScrollView contentContainerStyle={{ padding: theme.space[4], gap: theme.space[3], paddingBottom: 140 }}>
        <Text accessibilityRole="header" style={{ fontFamily: fontFamily.bold, fontSize: theme.text.title.fontSize, color: theme.colors.ink }}>
          {t('groups.title')}
        </Text>
        <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>
          {title} · {t('groups.attending', { count: players.length })} · {t('groups.groupCount', { count: teamCount })}
        </Text>
        {!allowed ? <Banner tone="warning" message={t('groups.forbidden')} /> : null}
        {errorKey === 'groups.constraintConflict' ? (
          <Banner tone="warning" message={t('groups.constraintConflict')} />
        ) : null}
        {errorKey === 'groups.conflict' ? <Banner tone="warning" message={t('groups.conflict')} /> : null}
        {errorKey === 'groups.error' ? <Banner tone="danger" message={t('groups.error')} /> : null}
        <SegmentedControl
          value={mode}
          onChange={(v) => {
            const next = v as Mode;
            setMode(next);
            if (next === 'auto') void onAutoBalance(seed);
          }}
          options={[
            { value: 'auto', label: t('groups.mode.auto') },
            { value: 'manual', label: t('groups.mode.manual') },
            { value: 'draft', label: t('groups.mode.draft') },
          ]}
        />
        <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>{t('groups.hint')}</Text>
        <View style={{ gap: theme.space[2] }}>
          <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>{t('groups.constraints.title')}</Text>
          {savedPresets.length > 0 ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}>
              {savedPresets.map((p) => (
                <Pressable
                  key={p.id}
                  accessibilityRole="button"
                  accessibilityLabel={p.label}
                  onPress={() => applyPreset(p.constraint_def)}
                  style={{
                    paddingVertical: theme.space[1],
                    paddingHorizontal: theme.space[2],
                    backgroundColor: theme.colors.brandSoft,
                    borderRadius: theme.radius.sm,
                  }}
                >
                  <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.brandText }}>{p.label}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}>
            {(['same', 'diff', 'fix_team', 'captain'] as const).map((kind) => (
              <Pressable
                key={kind}
                accessibilityRole="button"
                accessibilityLabel={t(`groups.constraints.add.${kind}`)}
                onPress={() => addConstraint(kind)}
                style={{
                  paddingVertical: theme.space[2],
                  paddingHorizontal: theme.space[3],
                  borderWidth: 1,
                  borderColor: theme.colors.line,
                  borderRadius: theme.radius.sm,
                }}
              >
                <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.ink }}>
                  {t(`groups.constraints.add.${kind}`)}
                </Text>
              </Pressable>
            ))}
          </View>
          {constraints.map((c) => (
            <Text key={c.key} style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>
              {c.type === 'same' || c.type === 'diff'
                ? t(`groups.constraints.line.${c.type}`, {
                    a: playerName(players, c.a),
                    b: playerName(players, c.b),
                  })
                : c.type === 'fix_team'
                  ? t('groups.constraints.line.fix_team', {
                      name: playerName(players, c.player_id),
                      n: c.team_index + 1,
                    })
                  : t('groups.constraints.line.captain', {
                      name: playerName(players, c.player_id),
                    })}
            </Text>
          ))}
        </View>
        {Array.from({ length: teamCount }, (_, i) => i + 1).map((teamNo) => {
          const members = players.filter((p) => assignment[p.user_id] === teamNo);
          const avg = averages[teamNo - 1] ?? 0;
          const capId = captains[teamNo - 1];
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
                {t('groups.groupLabel', { n: teamNo })} · {t('groups.avg', { avg: Math.round(avg * 10) / 10, count: members.length })}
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
                    {p.name}
                    {capId === p.user_id ? ` · ${t('groups.captain')}` : ''} · {p.handicap}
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
          <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>{t('groups.unassigned')}</Text>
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
                {p.name} · {p.handicap}
              </Text>
            </Pressable>
          ))}
          {selected ? (
            <View style={{ flexDirection: 'row', gap: theme.space[2], flexWrap: 'wrap' }}>
              {Array.from({ length: teamCount }, (_, i) => i + 1).map((teamNo) => (
                <Pressable
                  key={teamNo}
                  accessibilityRole="button"
                  accessibilityLabel={t('groups.moveTo', { n: teamNo })}
                  onPress={() => assignTo(teamNo)}
                  style={{
                    paddingVertical: theme.space[2],
                    paddingHorizontal: theme.space[3],
                    backgroundColor: theme.colors.brandSoft,
                    borderRadius: theme.radius.sm,
                  }}
                >
                  <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.brandText }}>
                    {t('groups.moveTo', { n: teamNo })}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>
        {mode === 'auto' ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('groups.reshuffle')}
            onPress={() => void onAutoBalance(Math.floor(Math.random() * 1_000_000))}
          >
            <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.brandText }}>{t('groups.reshuffle')}</Text>
          </Pressable>
        ) : null}
      </ScrollView>
      <BottomActionBar
        hint={
          spread >= 3
            ? t('groups.balance.warn', { n: Math.round(spread * 10) / 10 })
            : t('groups.balance.good', { n: Math.round(spread * 10) / 10 })
        }
        actions={[
          {
            label: t('groups.finalize'),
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