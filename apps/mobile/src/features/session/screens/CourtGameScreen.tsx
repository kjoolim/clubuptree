import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import { useAuth } from '../../../lib/auth/AuthContext';
import { useOnline } from '../../../lib/platform';
import { newUuid } from '../../../lib/uuid';
import { Banner } from '../../../ui/Banner';
import { BottomActionBar } from '../../../ui/BottomActionBar';
import { BottomSheet } from '../../../ui/BottomSheet';
import { Button } from '../../../ui/Button';
import { Card } from '../../../ui/Card';
import { Chip } from '../../../ui/Chip';
import { ScreenHeader } from '../../../ui/ScreenHeader';
import { Skeleton } from '../../../ui/Skeleton';
import { useTheme } from '../../../ui/theme';
import { useClubStore } from '../../club/clubStore';
import { useAppOutbox } from '../../sync/appOutbox';
import {
  confirmFormatChange,
  courtFinish,
  courtStart,
  editLockedGame,
  loadGame,
  subscribeBoardChannel,
  updateScore,
  type GameSnapshot,
  type ScorePair,
  type SessionFormat,
} from '../api';
import { fullPlayerName } from '../boardView';
import {
  canEditScores,
  courtHeaderLabel,
  currentSetScores,
  formatDisplay,
  formatElapsed,
  isOlderGameUpdatedAt,
  latestScoreEdit,
  relativeAgoSec,
  withBumpedScore,
} from '../courtView';
import {
  OUTBOX_SESSION_COURT_FINISH,
  OUTBOX_SESSION_COURT_START,
  OUTBOX_SESSION_UPDATE_SCORE,
  type CourtFinishPayload,
  type CourtStartPayload,
  type UpdateScorePayload,
} from '../sessionPayload';

/** SCR-611 코트 게임 (FR-I08·I09, 목업 BadmintonCourt) */
export function CourtGameScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { user } = useAuth();
  const { isOnline } = useOnline();
  const { enqueue, outbox } = useAppOutbox();
  const { id, gameId } = useLocalSearchParams<{ id: string; gameId: string }>();
  const meId = user?.id ?? '';

  const [snap, setSnap] = useState<GameSnapshot | null>(null);
  const [localScores, setLocalScores] = useState<ScorePair[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [queued, setQueued] = useState(false);
  const [formatOpen, setFormatOpen] = useState(false);
  const [finishOpen, setFinishOpen] = useState(false);
  const [reasonOpen, setReasonOpen] = useState(false);
  const [lockReason, setLockReason] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const sub = useRef<{ close: () => void } | null>(null);
  const scoreDebounce = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** 디바운스·전송이 끝나기 전에 realtime reload가 낙관적 점수를 지우지 않게 */
  const scoreWritesInFlight = useRef(0);
  /** bump마다 증가. 늦게 끝난 저장·재조회가 더 최신 점수를 덮지 않게 */
  const scoreRev = useRef(0);
  const ackedRev = useRef(0);
  const pendingScores = useRef<ScorePair[] | null>(null);
  const pendingFormat = useRef<SessionFormat | null | undefined>(undefined);
  const writeChain = useRef(Promise.resolve());
  /** 이미 화면에 반영한 session_games.updated_at. 더 이전 재조회는 버린다 */
  const latestGameAt = useRef<string | null>(null);
  const hasSnap = useRef(false);

  const clubRole = useClubStore((s) => {
    const clubId = snap?.session.club_id ?? s.activeClubId;
    return s.clubs.find((c) => c.id === clubId)?.role;
  });
  const isAdmin = clubRole === 'owner' || clubRole === 'admin';

  /** 단일 스레드에서 비교 후 갱신. 더 이전 updated_at이면 false */
  const adoptGame = useCallback((updatedAt: string | null | undefined) => {
    if (isOlderGameUpdatedAt(updatedAt, latestGameAt.current)) return false;
    if (updatedAt && !Number.isNaN(Date.parse(updatedAt))) latestGameAt.current = updatedAt;
    return true;
  }, []);

  const reload = useCallback(async () => {
    if (!gameId) return;
    setLoadError(false);
    try {
      const next = await loadGame(gameId);
      // 코트 시작·다른 코트 저장의 늦은 재조회가 이미 올린 점수를 지우지 않는다 (FLOW-21)
      if (!adoptGame(next.game.updated_at)) return;
      hasSnap.current = true;
      setSnap(next);
      setLocalScores((prev) => {
        if (prev == null) return null;
        if (scoreDebounce.current || scoreWritesInFlight.current > 0) return prev;
        if (scoreRev.current !== ackedRev.current) return prev;
        return null;
      });
    } catch {
      // 이미 점수판이 있으면 배경 재조회 실패로 화면을 내리지 않는다
      if (!hasSnap.current) setLoadError(true);
    }
  }, [adoptGame, gameId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    if (!id) return;
    sub.current?.close();
    const channel = subscribeBoardChannel(id, () => {
      void reload();
    });
    sub.current = channel;
    return () => {
      channel.close();
      sub.current = null;
    };
  }, [id, reload]);

  useEffect(() => {
    const tmr = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(tmr);
  }, []);

  useEffect(
    () => () => {
      if (scoreDebounce.current) clearTimeout(scoreDebounce.current);
    },
    [],
  );

  const game = snap?.game;
  const scores = localScores ?? game?.scores ?? [];
  const cur = currentSetScores(scores);

  const myPlayerState = snap?.myPlayerState ?? 'absent';

  const editGate = snap
    ? canEditScores({
        sessionStatus: snap.session.status,
        lockedAt: snap.session.locked_at,
        gameStatus: snap.game.status,
        meId,
        team1: snap.game.team1,
        team2: snap.game.team2,
        isAdmin,
        myPlayerState,
      })
    : { ok: false, lockedAdminOnly: false };

  const scoreEditable = editGate.ok && (game?.status === 'playing' || game?.status === 'finished');

  const courtMeta = useMemo(() => {
    if (!snap || !game) return null;
    const court = snap.session.courts.find((c) => c.no === game.court_no);
    const label = court?.label ?? (game.court_no != null ? String(game.court_no) : '—');
    return courtHeaderLabel(game, label);
  }, [snap, game]);

  const lastEdit = snap ? latestScoreEdit(snap.edits) : null;

  async function clearPendingScoresForGame() {
    const pending = await outbox.list();
    for (const item of pending) {
      if (item.type !== OUTBOX_SESSION_UPDATE_SCORE) continue;
      const p = item.payload as { game_id?: string };
      if (p.game_id === gameId) await outbox.remove(item.id);
    }
  }

  function queuePersist(rev: number) {
    scoreWritesInFlight.current += 1;
    writeChain.current = writeChain.current
      .catch(() => undefined)
      .then(async () => {
        try {
          if (rev !== scoreRev.current) return;
          const nextScores = pendingScores.current;
          if (!nextScores) return;
          await sendScores(nextScores, rev);
        } finally {
          scoreWritesInFlight.current = Math.max(0, scoreWritesInFlight.current - 1);
        }
      });
  }

  async function sendScores(nextScores: ScorePair[], rev: number) {
    if (!gameId || !id) return;
    if (rev !== scoreRev.current) return;
    if (ackedRev.current === rev && pendingScores.current == null) return;
    setErrorKey(null);

    const format = pendingFormat.current;
    const payload: UpdateScorePayload = {
      game_id: gameId,
      session_id: id,
      scores: nextScores,
      format: format ?? null,
    };
    const key = newUuid();
    await clearPendingScoresForGame();
    if (rev !== scoreRev.current) return;
    await enqueue({
      id: key,
      idempotencyKey: key,
      type: OUTBOX_SESSION_UPDATE_SCORE,
      payload,
    });
    if (rev !== scoreRev.current) return;

    if (!isOnline) {
      setQueued(true);
      return;
    }
    try {
      await updateScore(gameId, nextScores, format);
      await outbox.remove(key);
      if (rev !== scoreRev.current) return;
      pendingFormat.current = undefined;
      setQueued(false);
      const fresh = await loadGame(gameId);
      if (rev !== scoreRev.current) return;
      // 이 저장보다 새로운 재조회가 이미 있으면 낙관적 점수를 유지한다
      if (!adoptGame(fresh.game.updated_at)) return;
      hasSnap.current = true;
      ackedRev.current = rev;
      pendingScores.current = null;
      setSnap(fresh);
      setLocalScores(null);
    } catch (e) {
      const name = e instanceof Error ? e.name : '';
      if (name === 'FORBIDDEN' || name === 'INVALID_STATE' || name === 'VALIDATION_FAILED') {
        await outbox.remove(key);
        if (rev !== scoreRev.current) return;
        pendingScores.current = null;
        pendingFormat.current = undefined;
        ackedRev.current = rev;
        setLocalScores(null);
        setErrorKey(name === 'FORBIDDEN' ? 'session.court.forbidden' : 'session.court.error');
      } else if (rev === scoreRev.current) {
        setQueued(true);
      }
    }
  }

  function scheduleScorePersist() {
    if (scoreDebounce.current) clearTimeout(scoreDebounce.current);
    const rev = scoreRev.current;
    scoreDebounce.current = setTimeout(() => {
      scoreDebounce.current = null;
      queuePersist(rev);
    }, 280);
  }

  async function flushPendingScores() {
    if (scoreDebounce.current) {
      clearTimeout(scoreDebounce.current);
      scoreDebounce.current = null;
      if (scoreRev.current !== ackedRev.current && pendingScores.current) {
        queuePersist(scoreRev.current);
      }
    }
    await writeChain.current;
  }

  function bump(side: 1 | 2, delta: number) {
    if (!scoreEditable) return;
    // 렌더에 묶인 scores가 아니라 마지막으로 누른 점수를 기준으로 올린다
    const base = pendingScores.current ?? localScores ?? game?.scores ?? [];
    const next = withBumpedScore(base, side, delta);
    pendingScores.current = next;
    setLocalScores(next);
    if (editGate.lockedAdminOnly) {
      setReasonOpen(true);
      return;
    }
    scoreRev.current += 1;
    scheduleScorePersist();
  }

  async function onStart() {
    if (!gameId || !id || !game || busy) return;
    setBusy(true);
    setErrorKey(null);
    const payload: CourtStartPayload = {
      game_id: gameId,
      session_id: id,
      format: game.format,
    };
    const key = newUuid();
    try {
      await enqueue({
        id: key,
        idempotencyKey: key,
        type: OUTBOX_SESSION_COURT_START,
        payload,
      });
      if (!isOnline) {
        setQueued(true);
        return;
      }
      try {
        await courtStart(gameId, game.format);
        await outbox.remove(key);
        await reload();
      } catch (e) {
        const name = e instanceof Error ? e.name : '';
        if (name === 'FORBIDDEN' || name === 'INVALID_STATE') {
          await outbox.remove(key);
          setErrorKey(name === 'FORBIDDEN' ? 'session.court.forbidden' : 'session.court.error');
        } else {
          setQueued(true);
        }
      }
    } finally {
      setBusy(false);
    }
  }

  async function onConfirmFinish() {
    if (!gameId || !id || busy) return;
    setBusy(true);
    setErrorKey(null);
    // 디바운스가 남긴 점수가 코트 아웃 뒤의 늦은 update_score에 덮이지 않게 먼저 보낸다
    const finalScores = pendingScores.current ?? (scores.length > 0 ? scores : [{ t1: 0, t2: 0 }]);
    try {
      await flushPendingScores();
    } catch {
      // 점수 저장 실패여도 화면의 점수로 끝내기를 시도한다
    }
    const payload: CourtFinishPayload = {
      game_id: gameId,
      session_id: id,
      scores: finalScores,
    };
    const key = newUuid();
    try {
      await enqueue({
        id: key,
        idempotencyKey: key,
        type: OUTBOX_SESSION_COURT_FINISH,
        payload,
      });
      if (!isOnline) {
        setQueued(true);
        setFinishOpen(false);
        return;
      }
      try {
        await courtFinish(gameId, id, finalScores);
        await outbox.remove(key);
        setFinishOpen(false);
        router.replace(`/session/${id}` as Href);
      } catch (e) {
        const name = e instanceof Error ? e.name : '';
        if (name === 'FORBIDDEN' || name === 'INVALID_STATE' || name === 'VALIDATION_FAILED') {
          await outbox.remove(key);
          setErrorKey(name === 'FORBIDDEN' ? 'session.court.forbidden' : 'session.court.error');
        } else {
          setQueued(true);
          setFinishOpen(false);
        }
      }
    } finally {
      setBusy(false);
    }
  }

  async function onPickFormat(fmt: SessionFormat) {
    setFormatOpen(false);
    if (!game) return;
    if (game.status === 'called') {
      setSnap((s) => (s ? { ...s, game: { ...s.game, format: fmt } } : s));
      return;
    }
    if (game.status === 'playing') {
      const base = pendingScores.current ?? localScores ?? game.scores ?? [];
      const next = base.length ? base : [{ t1: 0, t2: 0 }];
      pendingScores.current = next;
      pendingFormat.current = fmt;
      scoreRev.current += 1;
      setLocalScores(next);
      if (scoreDebounce.current) {
        clearTimeout(scoreDebounce.current);
        scoreDebounce.current = null;
      }
      queuePersist(scoreRev.current);
    }
  }

  async function onConfirmPendingFormat() {
    if (!gameId || busy) return;
    setBusy(true);
    try {
      await confirmFormatChange(gameId);
      await reload();
    } catch {
      setErrorKey('session.court.error');
    } finally {
      setBusy(false);
    }
  }

  async function onSubmitLockedEdit() {
    if (!gameId || !lockReason.trim() || !localScores || busy) return;
    setBusy(true);
    try {
      await editLockedGame(gameId, localScores, lockReason.trim());
      setReasonOpen(false);
      setLockReason('');
      await reload();
    } catch {
      setErrorKey('session.court.error');
    } finally {
      setBusy(false);
    }
  }

  const goBack = () =>
    id
      ? router.replace(`/session/${id}` as Href)
      : router.canGoBack()
        ? router.back()
        : router.replace('/home' as Href);

  if (loadError || !snap || !game || !courtMeta) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
        <ScreenHeader
          title={t('session.court.title')}
          leading={{ kind: 'back', label: t('session.board.back'), onPress: goBack }}
        />
        <View style={{ padding: theme.space[4] }}>
          {loadError ? (
            <>
              <Banner tone="danger" message={t('session.court.loadError')} />
              <Button label={t('session.court.retry')} onPress={() => void reload()} />
            </>
          ) : (
            <Skeleton height={theme.size.buttonLg * 4} />
          )}
        </View>
      </View>
    );
  }

  const headerTitle =
    courtMeta.phase === 'playing'
      ? t('session.court.headerPlaying', { court: courtMeta.court })
      : courtMeta.phase === 'called'
        ? t('session.court.headerCalled', { court: courtMeta.court })
        : t('session.court.headerFinished', { court: courtMeta.court });

  const teamNames = (ids: string[]) => (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 2 }}>
      {ids.map((uid, i) => {
        const name = fullPlayerName(uid, snap.names, meId, t('session.board.me'));
        const g = snap.grades[uid];
        const mine = uid === meId;
        return (
          <View key={uid} style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
            {i > 0 ? (
              <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
                {t('session.board.nameSep')}
              </Text>
            ) : null}
            <Text
              style={{
                ...theme.text.body,
                color: theme.colors.ink,
                fontWeight: mine ? '700' : undefined,
              }}
            >
              {name}
            </Text>
            {g ? (
              <Text
                style={{ ...theme.text.caption, color: theme.colors.brandText, fontWeight: '700' }}
              >
                {g}
              </Text>
            ) : null}
          </View>
        );
      })}
    </View>
  );

  const scoreRow = (side: 1 | 2, mark: string, label: string, ids: string[]) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[2] }}>
      <View style={{ flex: 1, gap: theme.space[1] }}>
        <Text style={{ ...theme.text.bodyStrong, color: theme.colors.ink }}>
          {mark} {label}
        </Text>
        {teamNames(ids)}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t(
          side === 1 ? 'session.court.scoreMinus1' : 'session.court.scoreMinus2',
        )}
        disabled={!scoreEditable || busy}
        onPress={() => bump(side, -1)}
        style={{
          minWidth: theme.size.touchMin,
          minHeight: theme.size.touchMin,
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: theme.radius.md,
          backgroundColor: theme.colors.surfaceAlt,
        }}
      >
        <Text style={{ ...theme.text.title, color: theme.colors.ink }}>−</Text>
      </Pressable>
      <Text
        accessibilityRole="text"
        accessibilityLabel={t(side === 1 ? 'session.court.score1' : 'session.court.score2', {
          n: side === 1 ? cur.t1 : cur.t2,
        })}
        style={{
          ...theme.text.score,
          color: theme.colors.ink,
          width: 72,
          textAlign: 'center',
          fontVariant: ['tabular-nums'],
        }}
      >
        {side === 1 ? cur.t1 : cur.t2}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t(side === 1 ? 'session.court.scorePlus1' : 'session.court.scorePlus2')}
        disabled={!scoreEditable || busy}
        onPress={() => bump(side, 1)}
        style={{
          minWidth: theme.size.touchMin,
          minHeight: theme.size.touchMin,
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: theme.radius.md,
          backgroundColor: theme.colors.brandSoft,
        }}
      >
        <Text style={{ ...theme.text.title, color: theme.colors.ink }}>+</Text>
      </Pressable>
    </View>
  );

  const elapsedAside =
    game.status === 'playing' ? (
      <Text
        accessibilityRole="text"
        accessibilityLabel={t('session.court.elapsed', {
          time: formatElapsed(game.started_at, nowMs),
        })}
        style={{
          ...theme.text.label,
          color: theme.colors.inkMuted,
          fontVariant: ['tabular-nums'],
          paddingHorizontal: theme.space[2],
        }}
      >
        {formatElapsed(game.started_at, nowMs)}
      </Text>
    ) : null;

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <ScreenHeader
        title={headerTitle}
        leading={{ kind: 'back', label: t('session.board.back'), onPress: goBack }}
        aside={elapsedAside}
      />
      <ScrollView
        contentContainerStyle={{
          padding: theme.space[4],
          gap: theme.space[3],
          paddingBottom: theme.space[8],
        }}
      >
        {errorKey ? <Banner tone="danger" message={t(errorKey)} /> : null}
        {queued ? <Banner tone="info" message={t('session.court.queued')} /> : null}

        <Card>
          <View
            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
          >
            <View style={{ flex: 1, paddingRight: theme.space[2] }}>
              <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
                {t('session.court.format')}
              </Text>
              <Text style={{ ...theme.text.bodyStrong, color: theme.colors.ink }}>
                {formatDisplay(game.format, (cap) => t('session.court.deuceCap', { n: cap }))}
              </Text>
            </View>
            {(game.status === 'called' || game.status === 'playing') && editGate.ok ? (
              <Chip
                label={t('session.court.changeFormat')}
                onPress={() => setFormatOpen(true)}
                accessibilityLabel={t('session.court.changeFormat')}
              />
            ) : null}
          </View>
        </Card>

        {game.pending_format ? (
          <Banner
            tone="warning"
            message={t('session.court.pendingFormat', {
              format: formatDisplay(game.pending_format, (cap) =>
                t('session.court.deuceCap', { n: cap }),
              ),
            })}
          />
        ) : null}
        {game.pending_format &&
        game.pending_format_by &&
        game.pending_format_by !== meId &&
        (game.team1.includes(meId) || game.team2.includes(meId) || isAdmin) ? (
          <Button
            label={t('session.court.confirmFormat')}
            onPress={() => void onConfirmPendingFormat()}
            disabled={busy}
          />
        ) : null}

        <Card>
          <View style={{ gap: theme.space[4] }}>
            {scoreRow(1, '●', t('session.court.team1'), game.team1)}
            <View style={{ height: 1, backgroundColor: theme.colors.line }} />
            {scoreRow(2, '▲', t('session.court.team2'), game.team2)}
          </View>
        </Card>

        <View
          style={{
            backgroundColor: theme.colors.surfaceAlt,
            borderRadius: theme.radius.md,
            padding: theme.space[3],
          }}
        >
          <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
            {t('session.court.scoreHint')}
          </Text>
        </View>

        {lastEdit ? (
          <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
            {t('session.court.recentEdit', {
              name: fullPlayerName(lastEdit.editorId, snap.names, meId, t('session.board.me')),
              from: `${lastEdit.from.t1}:${lastEdit.from.t2}`,
              to: `${lastEdit.to.t1}:${lastEdit.to.t2}`,
              ago: t('session.court.agoSec', { n: relativeAgoSec(lastEdit.atMs, nowMs) }),
            })}
          </Text>
        ) : null}
      </ScrollView>

      {game.status === 'called' ? (
        <BottomActionBar
          hint={t('session.court.startHint')}
          actions={[
            {
              label: t('session.court.start'),
              onPress: () => void onStart(),
              variant: 'primary',
              disabled: busy,
            },
          ]}
        />
      ) : null}

      {game.status === 'playing' ? (
        <BottomActionBar
          hint={t('session.court.finishHint')}
          actions={[
            {
              label: t('session.court.finish'),
              onPress: () => setFinishOpen(true),
              variant: 'primary',
              disabled: busy || !editGate.ok,
            },
          ]}
        />
      ) : null}

      <BottomSheet
        visible={formatOpen}
        title={t('session.court.formatSheet')}
        closeLabel={t('session.board.enqueueClose')}
        onClose={() => setFormatOpen(false)}
      >
        <View style={{ gap: theme.space[2], paddingBottom: theme.space[4] }}>
          {snap.formats.map((f) => (
            <Pressable
              key={f.id}
              accessibilityRole="button"
              accessibilityLabel={f.label}
              onPress={() => void onPickFormat(f)}
              style={{
                minHeight: theme.size.touchMin,
                paddingHorizontal: theme.space[3],
                justifyContent: 'center',
                borderRadius: theme.radius.md,
                borderWidth: 1,
                borderColor: f.id === game.format.id ? theme.colors.brand : theme.colors.line,
                backgroundColor:
                  f.id === game.format.id ? theme.colors.brandSoft : theme.colors.surface,
              }}
            >
              <Text style={{ ...theme.text.bodyStrong, color: theme.colors.ink }}>
                {formatDisplay(f, (cap) => t('session.court.deuceCap', { n: cap }))}
              </Text>
            </Pressable>
          ))}
        </View>
      </BottomSheet>

      <BottomSheet
        visible={finishOpen}
        title={t('session.court.finishConfirmTitle')}
        closeLabel={t('session.board.enqueueClose')}
        onClose={() => setFinishOpen(false)}
      >
        <View style={{ gap: theme.space[3], paddingBottom: theme.space[4] }}>
          <Text style={{ ...theme.text.body, color: theme.colors.ink }}>
            {t('session.court.finishConfirmBody', { t1: cur.t1, t2: cur.t2 })}
          </Text>
          <Button
            label={t('session.court.finishConfirm')}
            onPress={() => void onConfirmFinish()}
            disabled={busy}
          />
        </View>
      </BottomSheet>

      <BottomSheet
        visible={reasonOpen}
        title={t('session.court.lockReasonTitle')}
        closeLabel={t('session.board.enqueueClose')}
        onClose={() => {
          setReasonOpen(false);
          setLocalScores(null);
          setLockReason('');
        }}
      >
        <View style={{ gap: theme.space[3], paddingBottom: theme.space[4] }}>
          <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
            {t('session.court.lockReasonHint')}
          </Text>
          <TextInput
            accessibilityLabel={t('session.court.lockReasonLabel')}
            value={lockReason}
            onChangeText={setLockReason}
            placeholder={t('session.court.lockReasonPlaceholder')}
            style={{
              ...theme.text.body,
              color: theme.colors.ink,
              borderWidth: 1,
              borderColor: theme.colors.line,
              borderRadius: theme.radius.md,
              padding: theme.space[3],
              minHeight: theme.size.touchMin,
            }}
          />
          <Button
            label={t('session.court.lockReasonSubmit')}
            onPress={() => void onSubmitLockedEdit()}
            disabled={busy || !lockReason.trim()}
          />
        </View>
      </BottomSheet>
    </View>
  );
}
