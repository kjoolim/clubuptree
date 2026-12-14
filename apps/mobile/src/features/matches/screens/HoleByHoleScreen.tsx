import {
  cumulativeVsPar,
  strokeForQuickMark,
  type HoleQuickKind,
} from '@clubuptree/core';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';

import { useAuth } from '../../../lib/auth/AuthContext';
import { useOnline } from '../../../lib/platform';
import { newUuid } from '../../../lib/uuid';
import { Banner } from '../../../ui/Banner';
import { BottomActionBar } from '../../../ui/BottomActionBar';
import { EmptyState } from '../../../ui/EmptyState';
import { ScrollScreen } from '../../../ui/ScrollScreen';
import { SegmentedControl } from '../../../ui/SegmentedControl';
import { useTheme } from '../../../ui/theme';
import { listClubMembers } from '../../club/membersApi';
import { useClubStore } from '../../club/clubStore';
import { useAppOutbox } from '../../sync/appOutbox';
import {
  editGolfScores,
  getCourseHolePars,
  getGolfRound,
  getMatch,
  listGolfScores,
  listMatchParticipants,
  type GolfRoundRow,
  type GolfScoreRow,
  type MatchRow,
} from '../api';
import { HolePlayerCard } from '../components/HolePlayerCard';
import { HoleStrip } from '../components/HoleStrip';
import { OUTBOX_EDIT_GOLF_SCORES } from '../golfHolePayload';
import {
  bumpHoleStroke,
  canSaveHoleScores,
  halfForIndex,
  indexesForHalf,
  initHoleScores,
  sumHoleScores,
  type HoleHalf,
} from '../holeByHoleView';
import { resolveDisplayHolePars } from '../scorecardView';

type PlayerState = {
  userId: string;
  name: string;
  holeScores: number[];
  /** 합계만 있던 경우 기존 gross — 홀 합과 일치해야 저장 */
  lockedGross: number | null;
  mulligans: number;
};

const SAVE_DEBOUNCE_MS = 450;

/**
 * CLU-180 / SCR-204: 홀별 입력
 * 스트립·전반/후반·같은 조 카드·빠른 버튼·자동 저장(아웃박스)
 */
export function HoleByHoleScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const { isOnline } = useOnline();
  const { enqueue, outbox, flush } = useAppOutbox();
  const clubs = useClubStore((s) => s.clubs);

  const [match, setMatch] = useState<MatchRow | null>(null);
  const [round, setRound] = useState<GolfRoundRow | null>(null);
  const [holePars, setHolePars] = useState<number[] | null>(null);
  const [courseNames, setCourseNames] = useState<{ out: string | null; in: string | null }>({
    out: null,
    in: null,
  });
  const [players, setPlayers] = useState<PlayerState[]>([]);
  const [holeIndex, setHoleIndex] = useState(0);
  const [half, setHalf] = useState<HoleHalf>('OUT');
  const [loadError, setLoadError] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [forbidden, setForbidden] = useState(false);
  const [queued, setQueued] = useState(false);
  const [saving, setSaving] = useState(false);

  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const playersRef = useRef(players);
  playersRef.current = players;

  const club = clubs.find((c) => c.id === match?.club_id);
  const isAdmin = club?.role === 'owner' || club?.role === 'admin';
  const holes = (round?.holes === 9 ? 9 : 18) as 9 | 18;
  const backHref = `/match/${id}` as Href;

  const canEdit = useMemo(() => {
    if (!match || match.sport !== 'golf') return false;
    if (match.status === 'pending') {
      return (
        match.entered_by === user?.id ||
        players.some((p) => p.userId === user?.id) ||
        isAdmin
      );
    }
    if (match.status === 'confirmed') return isAdmin;
    return false;
  }, [match, user?.id, players, isAdmin]);

  const reload = useCallback(async () => {
    if (!id) return;
    setLoadError(false);
    setForbidden(false);
    const m = await getMatch(id);
    if (m.sport !== 'golf') {
      setMatch(m);
      setRound(null);
      setHolePars(null);
      setPlayers([]);
      return;
    }
    const [r, scores, parts, members] = await Promise.all([
      getGolfRound(id),
      listGolfScores(id),
      listMatchParticipants(id),
      listClubMembers(m.club_id).catch(() => [] as { user_id: string; name: string }[]),
    ]);
    setMatch(m);
    setRound(r);
    if (!r) {
      setHolePars(null);
      setPlayers([]);
      return;
    }

    const h = (r.holes === 9 ? 9 : 18) as 9 | 18;
    let pars: number[] | null = null;
    try {
      const course = await getCourseHolePars(r.front_course_id, r.back_course_id, m.club_id);
      pars = resolveDisplayHolePars(h, r.hole_pars, course.front, course.back);
      setCourseNames({ out: course.frontName ?? null, in: course.backName ?? null });
    } catch {
      pars = resolveDisplayHolePars(h, r.hole_pars, null, null);
      setCourseNames({ out: null, in: null });
    }
    setHolePars(pars);

    const nameById = Object.fromEntries(members.map((x) => [x.user_id, x.name]));
    const me = user?.id;
    const nextPlayers: PlayerState[] = scores.slice(0, 4).map((s: GolfScoreRow) => {
      const hadHoles = (s.hole_scores?.length ?? 0) === h;
      return {
        userId: s.user_id,
        name:
          s.user_id === me
            ? t('record.me')
            : (nameById[s.user_id] ?? t('record.unknownMember')),
        holeScores: initHoleScores(h, s.hole_scores, pars),
        lockedGross: hadHoles ? null : s.gross,
        mulligans: s.mulligans_used ?? 0,
      };
    });
    // 참가자인데 스코어 행이 없으면(이상 케이스) 스킵 — RPC는 기존 행만 수정
    setPlayers(nextPlayers);

    const isPart =
      m.entered_by === me || parts.some((p) => p.user_id === me);
    const admin = clubs.find((c) => c.id === m.club_id);
    const adminOk = admin?.role === 'owner' || admin?.role === 'admin';
    if (m.status === 'confirmed' && !adminOk) setForbidden(true);
    else if (m.status === 'pending' && !isPart && !adminOk) setForbidden(true);
    else setForbidden(false);
  }, [id, user?.id, t, clubs]);

  useEffect(() => {
    void reload().catch(() => setLoadError(true));
  }, [reload]);

  useEffect(() => {
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
    };
  }, []);

  const stripIndexes = indexesForHalf(holes, half);

  useEffect(() => {
    if (!stripIndexes.includes(holeIndex) && stripIndexes[0] != null) {
      setHoleIndex(stripIndexes[0]);
    }
  }, [half, stripIndexes, holeIndex]);

  const mismatch = useMemo(
    () =>
      players.some(
        (p) =>
          p.lockedGross != null && sumHoleScores(p.holeScores) !== p.lockedGross,
      ),
    [players],
  );

  const scheduleSave = useCallback(() => {
    if (!id || !match || !canEdit) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      void (async () => {
        const list = playersRef.current;
        const h = (round?.holes === 9 ? 9 : 18) as 9 | 18;
        const payloadScores = list
          .filter((p) => canSaveHoleScores(p.holeScores, h, p.lockedGross))
          .map((p) => ({
            user_id: p.userId,
            gross: sumHoleScores(p.holeScores),
            hole_scores: p.holeScores,
            mulligans_used: p.mulligans,
          }));
        if (!payloadScores.length) return;

        const reason =
          match.status === 'confirmed' ? t('match.holes.autoSaveReason') : null;
        const key = newUuid();
        const payload = { match_id: id, scores: payloadScores, reason };
        setSaving(true);
        setSaveError(false);
        try {
          await enqueue({
            id: key,
            idempotencyKey: key,
            type: OUTBOX_EDIT_GOLF_SCORES,
            payload,
          });
          if (!isOnline) {
            setQueued(true);
            setSaving(false);
            return;
          }
          await editGolfScores(id, payloadScores, reason);
          await outbox.remove(key);
          setQueued(false);
          // 저장 성공 시 lockedGross 해제 (이제 홀별이 기준)
          setPlayers((prev) =>
            prev.map((p) =>
              payloadScores.some((s) => s.user_id === p.userId)
                ? { ...p, lockedGross: null }
                : p,
            ),
          );
        } catch {
          setSaveError(true);
        } finally {
          setSaving(false);
          void flush();
        }
      })();
    }, SAVE_DEBOUNCE_MS);
  }, [id, match, canEdit, round?.holes, t, enqueue, isOnline, outbox, flush]);

  function updatePlayer(userId: string, nextScores: number[]) {
    setPlayers((prev) => {
      const next = prev.map((p) =>
        p.userId === userId ? { ...p, holeScores: nextScores } : p,
      );
      playersRef.current = next;
      return next;
    });
    scheduleSave();
  }

  function setStroke(userId: string, index: number, value: number) {
    const p = players.find((x) => x.userId === userId);
    if (!p) return;
    const next = [...p.holeScores];
    next[index] = value;
    updatePlayer(userId, next);
  }

  function onBump(userId: string, delta: number) {
    const p = players.find((x) => x.userId === userId);
    if (!p) return;
    setStroke(userId, holeIndex, bumpHoleStroke(p.holeScores[holeIndex] ?? 4, delta));
  }

  function onQuick(userId: string, kind: HoleQuickKind) {
    const par = holePars?.[holeIndex] ?? null;
    setStroke(userId, holeIndex, strokeForQuickMark(par, kind));
  }

  function goHole(next: number) {
    if (next < 0 || next >= holes) return;
    setHoleIndex(next);
    setHalf(halfForIndex(next));
  }

  const primaryAction =
    holeIndex >= holes - 1
      ? {
          label: t('match.holes.done'),
          onPress: () => router.replace(backHref),
          variant: 'primary' as const,
        }
      : {
          label: t('match.holes.next'),
          onPress: () => goHole(holeIndex + 1),
          variant: 'primary' as const,
        };

  if (loadError) {
    return (
      <ScrollScreen title={t('match.holes.title')} backLabel={t('match.holes.back')} fallbackHref={backHref}>
        <Banner tone="danger" message={t('match.detail.error')} />
      </ScrollScreen>
    );
  }

  if (match && match.sport !== 'golf') {
    return (
      <ScrollScreen title={t('match.holes.title')} backLabel={t('match.holes.back')} fallbackHref={backHref}>
        <EmptyState
          message={t('match.holes.notGolf')}
          actionLabel={t('match.holes.backToDetail')}
          onAction={() => router.replace(backHref)}
        />
      </ScrollScreen>
    );
  }

  if (forbidden) {
    return (
      <ScrollScreen title={t('match.holes.title')} backLabel={t('match.holes.back')} fallbackHref={backHref}>
        <EmptyState
          message={t('match.holes.forbidden')}
          actionLabel={t('match.holes.backToDetail')}
          onAction={() => router.replace(backHref)}
        />
      </ScrollScreen>
    );
  }

  if (match?.sport === 'golf' && holePars == null && round) {
    return (
      <ScrollScreen title={t('match.holes.title')} backLabel={t('match.holes.back')} fallbackHref={backHref}>
        <Banner
          tone="warning"
          message={
            isAdmin
              ? t('match.detail.holeParsMissingAdmin')
              : t('match.detail.holeParsMissingMember')
          }
        />
        <EmptyState
          message={t('match.holes.waitForPars')}
          actionLabel={t('match.holes.backToDetail')}
          onAction={() => router.replace(backHref)}
        />
      </ScrollScreen>
    );
  }

  if (!round || !players.length) {
    return (
      <ScrollScreen title={t('match.holes.title')} backLabel={t('match.holes.back')} fallbackHref={backHref}>
        <EmptyState
          message={t('match.holes.noScores')}
          actionLabel={t('match.holes.backToDetail')}
          onAction={() => router.replace(backHref)}
        />
      </ScrollScreen>
    );
  }

  const holeNo = holeIndex + 1;
  const par = holePars?.[holeIndex] ?? null;
  const halfOptions =
    holes === 18
      ? [
          { value: 'OUT', label: t('match.holes.half.OUT') },
          { value: 'IN', label: t('match.holes.half.IN') },
        ]
      : [{ value: 'OUT', label: t('match.holes.half.OUT') }];

  return (
    <ScrollScreen
      title={t('match.holes.title')}
      backLabel={t('match.holes.back')}
      fallbackHref={backHref}
      footer={
        canEdit ? (
          <BottomActionBar
            hint={
              saving
                ? t('match.holes.saving')
                : queued
                  ? t('match.holes.queued')
                  : mismatch
                    ? t('match.holes.mismatchHint')
                    : undefined
            }
            actions={[
              {
                label: t('match.holes.prev'),
                onPress: () => goHole(holeIndex - 1),
                variant: 'secondary',
                disabled: holeIndex <= 0,
              },
              primaryAction,
            ]}
          />
        ) : null
      }
    >
      {saveError ? <Banner tone="danger" message={t('match.holes.saveError')} /> : null}
      {mismatch ? <Banner tone="warning" message={t('match.holes.mismatch')} /> : null}
      {queued ? <Banner tone="info" message={t('match.holes.queued')} /> : null}

      <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
        {round.course_name}
        {courseNames.out
          ? ` · ${courseNames.out}${courseNames.in ? `/${courseNames.in}` : ''}`
          : ''}
      </Text>

      {holes === 18 ? (
        <SegmentedControl
          accessibilityLabel={t('match.holes.halfLabel')}
          value={half}
          onChange={(v) => {
            const next = v as HoleHalf;
            setHalf(next);
            const idxs = indexesForHalf(holes, next);
            if (idxs[0] != null) setHoleIndex(idxs[0]);
          }}
          options={halfOptions}
        />
      ) : null}

      <HoleStrip
        indexes={stripIndexes}
        scores={players[0]?.holeScores ?? []}
        currentIndex={holeIndex}
        onSelect={(idx) => {
          setHoleIndex(idx);
          setHalf(halfForIndex(idx));
        }}
        holeLabel={(n) => t('match.holes.stripHole', { n })}
        stripLabel={t('match.holes.stripLabel')}
      />

      <Text accessibilityRole="header" style={{ ...theme.text.heading, color: theme.colors.ink }}>
        {t('match.holes.holeHeading', { n: holeNo })}
      </Text>

      <View style={{ gap: theme.space[3] }}>
        {players.map((p) => (
          <HolePlayerCard
            key={p.userId}
            name={p.name}
            strokes={p.holeScores[holeIndex] ?? 4}
            par={par}
            cumulativeVs={cumulativeVsPar(p.holeScores, holePars, holeIndex)}
            onBump={(d) => onBump(p.userId, d)}
            onQuick={(kind) => onQuick(p.userId, kind)}
          />
        ))}
      </View>
    </ScrollScreen>
  );
}
