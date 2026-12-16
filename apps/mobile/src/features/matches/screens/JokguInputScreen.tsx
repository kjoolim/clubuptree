import { ELO_INITIAL_RATING, teamAverage } from '@clubuptree/core';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { useAuth } from '../../../lib/auth/AuthContext';
import { deviceTimeZone } from '../../../lib/datetime';
import { useOnline } from '../../../lib/platform';
import { newUuid } from '../../../lib/uuid';
import { Badge } from '../../../ui/Badge';
import { Banner } from '../../../ui/Banner';
import { BottomActionBar } from '../../../ui/BottomActionBar';
import { BottomSheet } from '../../../ui/BottomSheet';
import { Button } from '../../../ui/Button';
import { Card } from '../../../ui/Card';
import { Chip } from '../../../ui/Chip';
import { ListRow } from '../../../ui/ListRow';
import { ScreenHeader } from '../../../ui/ScreenHeader';
import { Skeleton } from '../../../ui/Skeleton';
import { useTheme } from '../../../ui/theme';
import { listClubMembers } from '../../club/membersApi';
import { useClubStore } from '../../club/clubStore';
import { OUTBOX_JOKGU_MATCH, useAppOutbox } from '../../sync/appOutbox';
import {
  findJokguTeamSheet,
  getJokguClubRules,
  listEloRatings,
  PERMANENT_MATCH_ERRORS,
  submitJokguMatch,
  type JokguClubRules,
  type JokguMatchPayload,
  type JokguTeamSheet,
} from '../api';
import {
  assignmentFromTeams,
  bumpScore,
  checkTeams,
  confirmTarget,
  removeSet,
  scoreState,
  setWinner,
  sideMembers,
  todayRange,
  toggleSide,
  type SetRow,
  type Side,
  type SideAssignment,
} from '../jokguForm';

type Loaded = JokguClubRules & {
  members: { user_id: string; name: string; is_placeholder: boolean }[];
  ratings: Record<string, number>;
  sheet: JokguTeamSheet | null;
};

type Source = 'today' | 'event' | 'manual';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** SCR-202 족구 경기 입력 (FR-B20, FLOW-04). 목업 JokguInput · IMPLEMENTATION_GUIDE §5.6 */
export function JokguInputScreen() {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const { user } = useAuth();
  const { isOnline } = useOnline();
  const { outbox, enqueue } = useAppOutbox();
  const params = useLocalSearchParams<{ eventId?: string }>();
  const eventId = params.eventId && UUID_RE.test(params.eventId) ? params.eventId : undefined;
  const clubId = useClubStore((s) => s.activeClubId);
  const isAdmin = useClubStore((s) => {
    const role = s.clubs.find((c) => c.id === s.activeClubId)?.role;
    return role === 'owner' || role === 'admin';
  });

  const [data, setData] = useState<Loaded | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [step, setStep] = useState<'teams' | 'score'>('teams');
  const [source, setSource] = useState<Source>('manual');
  const [assignment, setAssignment] = useState<SideAssignment>({});
  const [form, setForm] = useState<{ sets: SetRow[]; active: number }>({
    sets: [{ s1: 0, s2: 0 }],
    active: 0,
  });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [queued, setQueued] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);

  const load = useCallback(async () => {
    if (!clubId) return;
    setLoadError(false);
    try {
      const range = todayRange(new Date(), deviceTimeZone());
      const [rules, members, ratings, sheet] = await Promise.all([
        getJokguClubRules(clubId),
        listClubMembers(clubId),
        listEloRatings(clubId),
        findJokguTeamSheet({ clubId, eventId, ...range }),
      ]);
      setData({
        ...rules,
        members: members
          .map((m) => ({
            user_id: m.user_id,
            name: m.name,
            is_placeholder: Boolean(m.is_placeholder),
          }))
          .sort((a, b) => a.name.localeCompare(b.name, 'ko')),
        ratings,
        sheet,
      });
      const side1 = sheet?.teams[1] ?? [];
      const side2 = sheet?.teams[2] ?? [];
      if (side1.length > 0 && side2.length > 0) {
        setAssignment(assignmentFromTeams(side1, side2));
        setSource(eventId ? 'event' : 'today');
        setStep('score');
      } else {
        setStep('teams');
      }
    } catch {
      setLoadError(true);
    }
  }, [clubId, eventId]);

  useEffect(() => {
    void load();
  }, [load]);

  const nameOf = useMemo(() => {
    const map = new Map((data?.members ?? []).map((m) => [m.user_id, m.name]));
    return (id: string) => map.get(id) ?? t('match.jokgu.unknownMember');
  }, [data?.members, t]);

  const sideLabel = (side: Side) => t(side === 1 ? 'match.jokgu.side1' : 'match.jokgu.side2');
  const sideMark = (side: Side) =>
    t(side === 1 ? 'match.jokgu.side1Mark' : 'match.jokgu.side2Mark');

  function close() {
    if (router.canGoBack()) router.back();
    else router.replace('/record' as Href);
  }

  const ruleLines = data
    ? [
        { key: 'points', title: t('match.jokgu.rulesSheet.points'), value: t('match.jokgu.rulesSheet.pointsValue', { n: data.rules.pointsPerSet }) },
        {
          key: 'sets',
          title: t('match.jokgu.rulesSheet.sets'),
          value: t('match.jokgu.rulesSheet.setsValue', { sets: data.rules.setsToWin * 2 - 1, wins: data.rules.setsToWin }),
        },
        {
          key: 'deuce',
          title: t('match.jokgu.rulesSheet.deuce'),
          value:
            data.rules.deuceCap != null
              ? t('match.jokgu.deuceCap', { cap: data.rules.deuceCap })
              : t('match.jokgu.deuceNoCap'),
        },
        { key: 'players', title: t('match.jokgu.rulesSheet.players'), value: t('match.jokgu.rulesSheet.playersValue', { n: data.playersPerSide }) },
      ]
    : [];

  const header = (
    <>
      <ScreenHeader
        title={t('match.jokgu.title')}
        leading={{ kind: 'close', label: t('match.jokgu.close'), onPress: close }}
        trailing={
          data
            ? {
                label: t('match.jokgu.rules'),
                accessibilityLabel: t('match.jokgu.rulesSheet.title'),
                onPress: () => setRulesOpen(true),
              }
            : undefined
        }
      />
      <BottomSheet
        visible={rulesOpen}
        title={t('match.jokgu.rulesSheet.title')}
        closeLabel={t('match.jokgu.close')}
        onClose={() => setRulesOpen(false)}
      >
        <View>
          {ruleLines.map((line) => (
            <ListRow key={line.key} title={line.title} value={line.value} />
          ))}
        </View>
        <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
          {t('match.jokgu.rulesSheet.hint')}
        </Text>
        <ListRow
          title={t('rules.search.openSearch')}
          onPress={() => {
            setRulesOpen(false);
            router.push('/rules' as Href);
          }}
          accessibilityLabel={t('rules.search.openSearch')}
          last
        />
      </BottomSheet>
    </>
  );

  const steps = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[2] }}>
      <Text
        style={{
          ...theme.text.label,
          color: step === 'teams' ? theme.colors.ink : theme.colors.brandText,
        }}
      >
        {step === 'teams'
          ? t('match.jokgu.stepTeams')
          : t('match.jokgu.stepDone', { step: t('match.jokgu.stepTeams') })}
      </Text>
      <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>—</Text>
      <Text
        style={{
          ...theme.text.label,
          color: step === 'score' ? theme.colors.ink : theme.colors.inkMuted,
        }}
      >
        {t('match.jokgu.stepScore')}
      </Text>
      <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>—</Text>
      <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
        {t('match.jokgu.stepSave')}
      </Text>
    </View>
  );

  if (queued) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
        {header}
        <View style={{ padding: theme.space[4], gap: theme.space[3] }}>
          <Card emphasized accessibilityLabel={t('match.jokgu.queuedTitle')}>
            <Text style={{ ...theme.text.heading, color: theme.colors.ink }}>
              {t('match.jokgu.queuedTitle')}
            </Text>
            <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
              {t('match.jokgu.queuedBody')}
            </Text>
          </Card>
          <Button
            label={t('match.jokgu.backToRecord')}
            size="lg"
            onPress={() => router.replace('/record' as Href)}
          />
        </View>
      </View>
    );
  }

  if (loadError || !data) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
        {header}
        <View style={{ padding: theme.space[4], gap: theme.space[3] }}>
          {loadError ? (
            <>
              <Banner tone="danger" message={t('match.jokgu.loadError')} />
              <Button label={t('match.jokgu.retry')} onPress={() => void load()} />
            </>
          ) : (
            <>
              <Skeleton height={theme.size.touchMin} />
              <Skeleton height={theme.size.touchMin * 3} />
              <Skeleton height={theme.size.touchMin * 5} />
            </>
          )}
        </View>
      </View>
    );
  }

  const { rules, playersPerSide, sheet } = data;
  const side1 = sideMembers(assignment, 1);
  const side2 = sideMembers(assignment, 2);

  if (step === 'teams') {
    const check = checkTeams(assignment, playersPerSide);
    const sheetTeamNos = sheet
      ? Object.keys(sheet.teams)
          .map(Number)
          .sort((a, b) => a - b)
      : [];
    const pickSheetTeam = (side: Side, teamNo: number) => {
      const members = sheet?.teams[teamNo] ?? [];
      const next: SideAssignment = {};
      for (const [id, s] of Object.entries(assignment)) if (s !== side) next[id] = s;
      for (const id of members) next[id] = side;
      setAssignment(next);
    };
    const isSheetTeamOn = (side: Side, teamNo: number) => {
      const members = sheet?.teams[teamNo] ?? [];
      const current = side === 1 ? side1 : side2;
      return (
        members.length > 0 &&
        members.length === current.length &&
        members.every((id) => assignment[id] === side)
      );
    };

    return (
      <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
        {header}
        <ScrollView
          contentContainerStyle={{ padding: theme.space[4], gap: theme.space[3] }}
          keyboardShouldPersistTaps="handled"
        >
          {steps}
          <Text style={{ ...theme.text.heading, color: theme.colors.ink }}>
            {t('match.jokgu.selectTitle')}
          </Text>
          <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
            {t('match.jokgu.selectHint', { max: playersPerSide })}
          </Text>

          {sheet && sheetTeamNos.length >= 2 ? (
            <Card accessibilityLabel={t('match.jokgu.fromSheet')}>
              <View style={{ gap: theme.space[2] }}>
                <Text style={{ ...theme.text.label, color: theme.colors.ink }}>
                  {t('match.jokgu.fromSheet')}
                </Text>
                {([1, 2] as const).map((side) => (
                  <View
                    key={side}
                    style={{
                      flexDirection: 'row',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      gap: theme.space[2],
                    }}
                  >
                    <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
                      {t('match.jokgu.asSide', { side: sideLabel(side) })}
                    </Text>
                    {sheetTeamNos.map((no) => (
                      <Chip
                        key={no}
                        label={t('match.jokgu.sheetTeam', { n: no })}
                        accessibilityLabel={`${t('match.jokgu.sheetTeam', { n: no })} ${t('match.jokgu.asSide', { side: sideLabel(side) })}`}
                        selected={isSheetTeamOn(side, no)}
                        onPress={() => pickSheetTeam(side, no)}
                      />
                    ))}
                  </View>
                ))}
              </View>
            </Card>
          ) : null}

          <Card>
            <View style={{ gap: theme.space[1] }}>
              {data.members.map((m, index) => (
                <View
                  key={m.user_id}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: theme.space[2],
                    paddingVertical: theme.space[1],
                    borderTopWidth: index === 0 ? 0 : 1,
                    borderTopColor: theme.colors.line,
                  }}
                >
                  <Text
                    numberOfLines={1}
                    style={{ ...theme.text.body, color: theme.colors.ink, flex: 1 }}
                  >
                    {m.name}
                    {m.user_id === user?.id ? ` · ${t('match.jokgu.me')}` : ''}
                  </Text>
                  {m.is_placeholder ? (
                    <Badge label={t('roster.badgeNotJoined')} variant="warning-soft" />
                  ) : null}
                  {([1, 2] as const).map((side) => (
                    <Chip
                      key={side}
                      label={sideMark(side)}
                      accessibilityLabel={t('match.jokgu.assign', {
                        name: m.name,
                        team: sideLabel(side),
                      })}
                      selected={assignment[m.user_id] === side}
                      onPress={() => setAssignment((prev) => toggleSide(prev, m.user_id, side))}
                    />
                  ))}
                </View>
              ))}
            </View>
          </Card>
        </ScrollView>
        <BottomActionBar
          hint={
            check.ok
              ? t('match.jokgu.selectCount', { n1: side1.length, n2: side2.length })
              : check.reason === 'tooMany'
                ? t('match.jokgu.tooMany', { max: playersPerSide })
                : t('match.jokgu.needBoth')
          }
          actions={[
            {
              label: t('match.jokgu.next'),
              disabled: !check.ok,
              onPress: () => {
                const fromSheet =
                  sheetTeamNos.some((no) => isSheetTeamOn(1, no)) &&
                  sheetTeamNos.some((no) => isSheetTeamOn(2, no));
                setSource(fromSheet ? (eventId ? 'event' : 'today') : 'manual');
                setStep('score');
              },
            },
          ]}
        />
      </View>
    );
  }

  const score = scoreState(form.sets, rules);
  const target = confirmTarget(assignment, user?.id, isAdmin);
  const hint = !score.validation.ok
    ? t(`match.jokgu.reason.${score.validation.reason}`)
    : target.kind === 'admin'
      ? t('match.jokgu.adminConfirm')
      : target.kind === 'side'
        ? t('match.jokgu.confirmTarget', { team: sideLabel(target.side) })
        : t('match.jokgu.confirmBoth');
  const saveLabel =
    score.winner != null
      ? t('match.jokgu.saveAs', {
          team: sideLabel(score.winner),
          score:
            score.winner === 1 ? `${score.wins1}:${score.wins2}` : `${score.wins2}:${score.wins1}`,
        })
      : t('match.jokgu.save');
  const formatAvg = (ids: string[]) =>
    ids.length === 0
      ? '—'
      : Math.round(
          teamAverage(ids.map((id) => data.ratings[id] ?? ELO_INITIAL_RATING)),
        ).toLocaleString(i18n.language);
  const totalSets = rules.setsToWin * 2 - 1;

  async function onSave() {
    if (!clubId || score.winner == null || saving) return;
    setSaving(true);
    setSaveError(null);
    const key = newUuid();
    const payload: JokguMatchPayload = {
      club_id: clubId,
      ...(sheet || eventId ? { event_id: sheet?.eventId ?? eventId } : {}),
      ...(source !== 'manual' && sheet ? { team_sheet_id: sheet.id } : {}),
      played_at: new Date().toISOString(),
      side1,
      side2,
      sets: form.sets,
      idempotency_key: key,
    };
    try {
      await enqueue({ id: key, idempotencyKey: key, type: OUTBOX_JOKGU_MATCH, payload });
      if (!isOnline) {
        setQueued(true);
        return;
      }
      try {
        const matchId = await submitJokguMatch(payload);
        await outbox.remove(key);
        router.replace(`/match/${matchId}` as Href);
      } catch (e) {
        const name = e instanceof Error ? e.name : '';
        if ((PERMANENT_MATCH_ERRORS as readonly string[]).includes(name)) {
          await outbox.remove(key);
          setSaveError(
            name === 'VALIDATION_FAILED' ? t('match.jokgu.errorRejected') : t('match.jokgu.error'),
          );
        } else {
          setQueued(true);
        }
      }
    } catch {
      setSaveError(t('match.jokgu.error'));
    } finally {
      setSaving(false);
    }
  }

  const teamCard = (side: Side, ids: string[]) => {
    const names = ids.map(nameOf);
    const avg = formatAvg(ids);
    const mine = !!user?.id && ids.includes(user.id);
    return (
      <View style={{ flex: 1 }}>
        <Card
          accessibilityLabel={t('match.jokgu.teamCardLabel', {
            team: sideLabel(side),
            names: names.join(', '),
            avg,
          })}
        >
          <View style={{ gap: theme.space[1] }}>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: theme.space[1] }}>
              <Text style={{ ...theme.text.heading, color: theme.colors.ink }}>
                {sideMark(side)}
              </Text>
              {mine ? (
                <Text style={{ ...theme.text.label, color: theme.colors.brandText }}>
                  {t('match.jokgu.me')}
                </Text>
              ) : null}
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: theme.space[2] }}>
              {names.map((name, i) => (
                <Text key={i} style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
                  {name}
                </Text>
              ))}
            </View>
            <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
              {t('match.jokgu.avg', { avg })}
            </Text>
          </View>
        </Card>
      </View>
    );
  };

  const stepperButton = (side: Side, delta: 1 | -1) => {
    const label = t(delta === 1 ? 'match.jokgu.plus' : 'match.jokgu.minus', {
      team: sideLabel(side),
    });
    const plus = delta === 1;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={() => setForm((prev) => bumpScore(prev, side, delta, rules))}
        style={{
          width: theme.size.buttonLg,
          height: theme.size.buttonLg,
          borderRadius: theme.radius.sm,
          alignItems: 'center',
          justifyContent: 'center',
          borderWidth: plus ? 0 : 1,
          borderColor: theme.colors.lineStrong,
          backgroundColor: plus ? theme.colors.brandSoft : theme.colors.surface,
        }}
      >
        <Text
          style={{
            ...theme.text.title,
            color: plus ? theme.colors.brandText : theme.colors.ink,
          }}
        >
          {plus ? '+' : '−'}
        </Text>
      </Pressable>
    );
  };

  const sourceText =
    source === 'today'
      ? t('match.jokgu.fromToday')
      : source === 'event' && sheet
        ? t('match.jokgu.fromEvent', { title: sheet.eventTitle })
        : t('match.jokgu.fromManual');

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      {header}
      <ScrollView contentContainerStyle={{ padding: theme.space[4], gap: theme.space[3] }}>
        {steps}
        <View style={{ flexDirection: 'row', gap: theme.space[2] }}>
          {teamCard(1, side1)}
          {teamCard(2, side2)}
        </View>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: theme.space[1],
          }}
        >
          <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
            {`${sourceText} ·`}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('match.jokgu.changeLabel')}
            onPress={() => setStep('teams')}
            style={{ minHeight: theme.size.touchMin, justifyContent: 'center' }}
          >
            <Text style={{ ...theme.text.label, color: theme.colors.brandText }}>
              {t('match.jokgu.change')}
            </Text>
          </Pressable>
        </View>

        <Card>
          <View style={{ gap: theme.space[2] }}>
            {form.sets.map((set, index) => {
              const n = index + 1;
              if (index !== form.active) {
                const w = setWinner(set, rules);
                return (
                  <Pressable
                    key={index}
                    accessibilityRole="button"
                    accessibilityLabel={
                      w
                        ? t('match.jokgu.setRowDone', {
                            n,
                            s1: set.s1,
                            s2: set.s2,
                            team: sideLabel(w),
                          })
                        : t('match.jokgu.setRowOpen', { n, s1: set.s1, s2: set.s2 })
                    }
                    onPress={() => setForm((prev) => ({ ...prev, active: index }))}
                    style={{
                      minHeight: theme.size.touchMin,
                      flexDirection: 'row',
                      alignItems: 'center',
                      paddingBottom: theme.space[2],
                      borderBottomWidth: 1,
                      borderBottomColor: theme.colors.line,
                    }}
                  >
                    <Text style={{ ...theme.text.body, color: theme.colors.inkMuted, flex: 1 }}>
                      {t('match.jokgu.set', { n })}
                    </Text>
                    <Text
                      style={{
                        ...theme.text.display,
                        color: theme.colors.ink,
                        flex: 2,
                        textAlign: 'center',
                      }}
                    >
                      {set.s1} : {set.s2}
                    </Text>
                    <Text
                      style={{
                        ...theme.text.label,
                        color: theme.colors.brandText,
                        flex: 1,
                        textAlign: 'right',
                      }}
                    >
                      {w ? sideLabel(w) : ''}
                    </Text>
                  </Pressable>
                );
              }
              return (
                <View key={index} style={{ gap: theme.space[2] }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <Text style={{ ...theme.text.label, color: theme.colors.ink, flex: 1 }}>
                      {t('match.jokgu.setInProgress', { n })}
                    </Text>
                    {!score.validation.ok &&
                    score.validation.reason === 'SERIES_OVER' &&
                    index === form.sets.length - 1 ? (
                      <Button
                        label={t('match.jokgu.removeSet')}
                        variant="danger-text"
                        onPress={() => setForm((prev) => removeSet(prev, index, rules))}
                      />
                    ) : null}
                  </View>
                  {([1, 2] as const).map((side) => {
                    const value = side === 1 ? set.s1 : set.s2;
                    return (
                      <View
                        key={side}
                        style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[3] }}
                      >
                        <Text
                          style={{
                            ...theme.text.bodyStrong,
                            color: theme.colors.ink,
                            minWidth: theme.size.buttonLg,
                          }}
                        >
                          {sideMark(side)}
                        </Text>
                        {stepperButton(side, -1)}
                        <Text
                          accessibilityLabel={t('match.jokgu.scoreLabel', {
                            team: sideLabel(side),
                            score: value,
                          })}
                          style={{
                            ...theme.text.score,
                            color: theme.colors.ink,
                            flex: 1,
                            textAlign: 'center',
                          }}
                        >
                          {value}
                        </Text>
                        {stepperButton(side, 1)}
                      </View>
                    );
                  })}
                </View>
              );
            })}
          </View>
        </Card>

        <Banner
          message={t('match.jokgu.ruleBanner', {
            points: rules.pointsPerSet,
            sets: totalSets,
            wins: rules.setsToWin,
            deuce:
              rules.deuceCap != null
                ? t('match.jokgu.deuceCap', { cap: rules.deuceCap })
                : t('match.jokgu.deuceNoCap'),
          })}
        />
        {saveError ? <Banner tone="danger" message={saveError} /> : null}
      </ScrollView>
      <BottomActionBar
        hint={hint}
        actions={[
          {
            label: saveLabel,
            disabled: score.winner == null || saving,
            onPress: () => void onSave(),
          },
        ]}
      />
    </View>
  );
}
