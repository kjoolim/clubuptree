import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, Pressable, ScrollView, Text, View } from 'react-native';

import { useAuth } from '../../../lib/auth/AuthContext';
import { getSiteUrl } from '../../../lib/env';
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
import {
  adminBlockCourt,
  checkIn,
  checkOut,
  clearCourt,
  closeSession,
  enqueue,
  getSessionRecap,
  leaveQueue,
  loadBoard,
  setResting,
  subscribeBoardChannel,
  type BoardSnapshot,
  type QueueMode,
  type SessionRecap,
} from '../api';
import {
  buildCourtTiles,
  buildWaitingRows,
  findMyNextGame,
  myStatus,
  sourceLabelKey,
  teamFullLabels,
  teamPairLabel,
  waitingSummary,
} from '../boardView';

/** SCR-610 배드민턴 게임판 (FR-I03~I10, 목업 BadmintonBoard) */
export function SessionBoardScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { user } = useAuth();
  const { id } = useLocalSearchParams<{ id: string }>();
  const meId = user?.id ?? '';
  const [board, setBoard] = useState<BoardSnapshot | null>(null);
  const clubRole = useClubStore((s) => {
    const clubId = board?.session.club_id ?? s.activeClubId;
    return s.clubs.find((c) => c.id === clubId)?.role;
  });
  const isAdmin = clubRole === 'owner' || clubRole === 'admin';

  const [loadError, setLoadError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [enqueueOpen, setEnqueueOpen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [recap, setRecap] = useState<SessionRecap | null>(null);
  const [recapError, setRecapError] = useState(false);
  const sub = useRef<{ close: () => void } | null>(null);

  const reload = useCallback(async () => {
    if (!id) return;
    setLoadError(false);
    try {
      const snap = await loadBoard(id);
      setBoard(snap);
    } catch {
      setLoadError(true);
    }
  }, [id]);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    if (!id) return;
    sub.current?.close();
    sub.current = subscribeBoardChannel(id, () => {
      void reload();
    });
    return () => {
      sub.current?.close();
      sub.current = null;
    };
  }, [id, reload]);

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!board || board.session.status !== 'closed') {
      // 열린 보드에서는 오늘 기록을 비운다 (이미 null이면 setState 생략)
      setRecap((prev) => (prev == null ? prev : null));
      setRecapError((prev) => (prev ? false : prev));
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const snap = await getSessionRecap(board.session.id);
        if (!cancelled) {
          setRecap(snap);
          setRecapError(false);
        }
      } catch {
        if (!cancelled) setRecapError(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [board]);

  const status = useMemo(
    () =>
      board && meId
        ? myStatus(board, meId)
        : { state: 'absent' as const, gamesPlayed: 0, wins: 0, waitRank: null, etaMin: null },
    [board, meId],
  );
  const next = useMemo(() => (board && meId ? findMyNextGame(board, meId) : null), [board, meId]);
  const courts = useMemo(() => (board ? buildCourtTiles(board, nowMs) : []), [board, nowMs]);
  const waiting = useMemo(() => (board && meId ? buildWaitingRows(board, meId) : []), [board, meId]);
  const waitSum = useMemo(() => (board ? waitingSummary(board) : { games: 0, solo: 0 }), [board]);

  async function run(action: () => Promise<void>, errKey = 'session.board.error') {
    setBusy(true);
    setErrorKey(null);
    try {
      await action();
      await reload();
    } catch (e) {
      const name = e instanceof Error ? e.name : '';
      setErrorKey(name === 'FORBIDDEN' ? 'session.board.forbidden' : errKey);
    } finally {
      setBusy(false);
    }
  }

  async function onEnqueue(mode: QueueMode) {
    if (!id || !meId) return;
    setEnqueueOpen(false);
    await run(async () => {
      await enqueue({ sessionId: id, mode, userIds: [meId] });
    }, 'session.board.enqueueError');
  }

  if (!board) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
        <ScreenHeader
          title={t('session.board.title')}
          leading={{
            kind: 'back',
            label: t('session.board.back'),
            onPress: () => (router.canGoBack() ? router.back() : router.replace('/home' as Href)),
          }}
        />
        <View style={{ padding: theme.space[4], gap: theme.space[3] }}>
          {loadError ? (
            <>
              <Banner tone="danger" message={t('session.board.loadError')} />
              <Button label={t('session.board.retry')} onPress={() => void reload()} />
            </>
          ) : (
            <>
              <Skeleton height={theme.size.buttonLg} />
              <Skeleton height={theme.size.buttonLg * 2} />
              <Skeleton height={theme.size.buttonLg * 3} />
            </>
          )}
        </View>
      </View>
    );
  }

  const fmt = board.session.default_format;
  const closed = board.session.status === 'closed';
  const checkedIn = status.state === 'in' || status.state === 'resting';
  const meLabel = t('session.board.me');
  const nameSep = t('session.board.nameSep');
  const vs = t('session.board.vs');

  const statusTitle =
    status.state === 'in' || status.state === 'resting'
      ? t(status.state === 'resting' ? 'session.board.statusResting' : 'session.board.statusIn', {
          games: status.gamesPlayed,
          wins: status.wins,
        })
      : status.state === 'out'
        ? t('session.board.statusOut')
        : t('session.board.statusAbsent');

  const statusSub =
    status.waitRank != null
      ? status.etaMin != null
        ? t('session.board.statusWaitEta', { rank: status.waitRank, min: status.etaMin })
        : t('session.board.statusWait', { rank: status.waitRank })
      : next?.waitRank === 0
        ? t('session.board.statusCalled')
        : t('session.board.statusIdle');

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <ScreenHeader
        title={t('session.board.header', { title: board.eventTitle ?? t('session.board.title') })}
        leading={{
          kind: 'back',
          label: t('session.board.back'),
          onPress: () => (router.canGoBack() ? router.back() : router.replace('/home' as Href)),
        }}
        trailing={
          board.session.display_token
            ? {
                label: t('session.board.bigScreen'),
                onPress: () => {
                  const token = board.session.display_token;
                  if (!token) return;
                  const path = `/display/${token}`;
                  // FR-I11: 웹에서는 새 탭(프로젝터), 네이티브는 같은 스택
                  if (Platform.OS === 'web' && typeof window !== 'undefined') {
                    window.open(`${getSiteUrl()}${path}`, '_blank', 'noopener,noreferrer');
                    return;
                  }
                  router.push(path as Href);
                },
              }
            : undefined
        }
      />

      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: theme.space[4],
          paddingVertical: theme.space[3],
          gap: theme.space[3],
          paddingBottom: theme.space[8],
        }}
      >
        {closed ? <Banner tone="warning" message={t('session.board.closed')} /> : null}
        {errorKey ? <Banner tone="danger" message={t(errorKey)} /> : null}

        {closed ? (
          <Card>
            <Text style={{ ...theme.text.bodyStrong, color: theme.colors.ink }}>
              {t('session.board.recapTitle')}
            </Text>
            {recapError ? (
              <Text style={{ ...theme.text.caption, color: theme.colors.danger, marginTop: theme.space[2] }}>
                {t('session.board.recapError')}
              </Text>
            ) : recap && recap.players.length === 0 ? (
              <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted, marginTop: theme.space[2] }}>
                {t('session.board.recapEmpty')}
              </Text>
            ) : recap ? (
              <View style={{ gap: theme.space[2], marginTop: theme.space[2] }}>
                {recap.players.slice(0, 12).map((p) => {
                  const deltaLabel =
                    p.delta > 0
                      ? t('session.board.recapDeltaUp', { n: p.delta })
                      : p.delta < 0
                        ? t('session.board.recapDeltaDown', { n: p.delta })
                        : t('session.board.recapDeltaZero');
                  return (
                    <View
                      key={p.user_id}
                      accessibilityRole="text"
                      accessibilityLabel={`${p.name} ${t('session.board.recapMeta', {
                        games: p.games,
                        wins: p.wins,
                        delta: deltaLabel,
                      })}`}
                      style={{ flexDirection: 'row', justifyContent: 'space-between', gap: theme.space[2] }}
                    >
                      <Text style={{ ...theme.text.body, color: theme.colors.ink, flex: 1 }}>{p.name}</Text>
                      <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
                        {t('session.board.recapMeta', {
                          games: p.games,
                          wins: p.wins,
                          delta: deltaLabel,
                        })}
                      </Text>
                    </View>
                  );
                })}
                {recap.frequent_pairs.length > 0 ? (
                  <View style={{ marginTop: theme.space[2], gap: theme.space[1] }}>
                    <Text style={{ ...theme.text.label, color: theme.colors.inkMuted }}>
                      {t('session.board.recapPairs')}
                    </Text>
                    {recap.frequent_pairs.slice(0, 5).map((pair) => (
                      <Text
                        key={`${pair.a_id}-${pair.b_id}`}
                        style={{ ...theme.text.caption, color: theme.colors.ink }}
                      >
                        {t('session.board.recapPairRow', {
                          a: pair.a_name,
                          b: pair.b_name,
                          games: pair.games,
                          wins: pair.wins,
                        })}
                      </Text>
                    ))}
                  </View>
                ) : null}
              </View>
            ) : (
              <Skeleton height={theme.size.buttonLg * 2} />
            )}
          </Card>
        ) : null}

        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[3] }}>
            <View
              accessibilityRole="image"
              accessibilityLabel={meLabel}
              style={{
                width: 44,
                height: 44,
                borderRadius: 22,
                backgroundColor: theme.colors.surfaceAlt,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text style={{ ...theme.text.bodyStrong, color: theme.colors.brandText }}>{meLabel}</Text>
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ ...theme.text.bodyStrong, color: theme.colors.ink }}>{statusTitle}</Text>
              <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>{statusSub}</Text>
            </View>
            {checkedIn && !closed ? (
              <Chip
                label={status.state === 'resting' ? t('session.board.resume') : t('session.board.rest')}
                onPress={() =>
                  void run(() => setResting(board.session.id, status.state !== 'resting'))
                }
              />
            ) : null}
          </View>
        </Card>

        {next?.game ? (
          <View
            style={{
              borderWidth: 2,
              borderColor: theme.colors.brand,
              borderRadius: theme.radius.md,
              overflow: 'hidden',
            }}
          >
            <Card>
              <Text style={{ ...theme.text.caption, color: theme.colors.brandText, fontWeight: '700' }}>
                {next.waitRank > 0
                  ? t('session.board.myNextWait', { rank: next.waitRank })
                  : t('session.board.myNextNow')}
              </Text>
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginTop: theme.space[2],
                  gap: theme.space[2],
                }}
              >
                <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 4 }}>
                  {teamFullLabels(next.game.team1, board.names, board.grades, meId!, meLabel).map((p, i) => (
                    <View key={`t1-${i}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
                      {i > 0 ? (
                        <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>{nameSep}</Text>
                      ) : null}
                      <Text
                        style={{
                          ...(p.name === meLabel ? theme.text.bodyStrong : theme.text.body),
                          color: theme.colors.ink,
                        }}
                      >
                        {p.name}
                      </Text>
                      {p.grade ? (
                        <Text style={{ ...theme.text.caption, color: theme.colors.brandText, fontWeight: '700' }}>
                          {p.grade}
                        </Text>
                      ) : null}
                    </View>
                  ))}
                </View>
                <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>{vs}</Text>
                <View
                  style={{
                    flex: 1,
                    flexDirection: 'row',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'flex-end',
                    gap: 4,
                  }}
                >
                  {teamFullLabels(next.game.team2, board.names, board.grades, meId!, meLabel).map((p, i) => (
                    <View key={`t2-${i}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
                      {i > 0 ? (
                        <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>{nameSep}</Text>
                      ) : null}
                      <Text style={{ ...theme.text.body, color: theme.colors.ink }}>{p.name}</Text>
                      {p.grade ? (
                        <Text style={{ ...theme.text.caption, color: theme.colors.brandText, fontWeight: '700' }}>
                          {p.grade}
                        </Text>
                      ) : null}
                    </View>
                  ))}
                </View>
              </View>
              <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted, marginTop: theme.space[2] }}>
                {t(sourceLabelKey(next.game.source))}
              </Text>
              {(next.game.status === 'called' || next.game.status === 'playing') && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('session.board.openCourt')}
                  onPress={() =>
                    router.push(`/session/${board.session.id}/game/${next.game.id}` as Href)
                  }
                  style={{ marginTop: theme.space[2], minHeight: theme.size.touchMin, justifyContent: 'center' }}
                >
                  <Text style={{ ...theme.text.label, color: theme.colors.brandText }}>
                    {t('session.board.openCourt')}
                  </Text>
                </Pressable>
              )}
            </Card>
          </View>
        ) : null}

        <Text style={{ ...theme.text.bodyStrong, color: theme.colors.ink, fontSize: 16 }}>
          {t('session.board.courts')}
          <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted, fontWeight: '500' }}>
            {` ${t('session.board.courtsMeta', {
              count: board.session.courts.length,
              format: fmt.label,
            })}`}
          </Text>
        </Text>

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}>
          {courts.map((c) => {
            const calling = c.game?.status === 'called';
            return (
              <Pressable
                key={c.no}
                accessibilityRole="button"
                accessibilityLabel={
                  calling
                    ? t('session.board.courtCalling', { label: c.label })
                    : t('session.board.courtLabel', { label: c.label })
                }
                disabled={!c.game || busy}
                onPress={() => {
                  if (c.game) {
                    router.push(`/session/${board.session.id}/game/${c.game.id}` as Href);
                  }
                }}
                onLongPress={
                  isAdmin && !closed
                    ? () => void run(() => adminBlockCourt(board.session.id, c.no, !c.blocked))
                    : undefined
                }
                style={{
                  width: '48%',
                  flexGrow: 1,
                  backgroundColor: calling
                    ? theme.colors.warningSoft
                    : c.blocked
                      ? theme.colors.surfaceAlt
                      : theme.colors.surface,
                  borderRadius: theme.radius.md,
                  borderWidth: 1,
                  borderColor: theme.colors.line,
                  padding: theme.space[3],
                }}
              >
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Text style={{ ...theme.text.bodyStrong, color: theme.colors.ink }}>{c.label}</Text>
                  {calling ? (
                    <Text style={{ ...theme.text.caption, color: theme.colors.warning, fontWeight: '700' }}>
                      {t('session.board.calling')}
                    </Text>
                  ) : c.blocked ? (
                    <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
                      {t('session.board.blocked')}
                    </Text>
                  ) : c.elapsedMin != null ? (
                    <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
                      {t('session.board.minutes', { n: c.elapsedMin })}
                    </Text>
                  ) : (
                    <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
                      {t('session.board.dash')}
                    </Text>
                  )}
                </View>
                {c.scoreLabel ? (
                  <Text
                    style={{
                      ...theme.text.title,
                      color: theme.colors.ink,
                      fontSize: 24,
                      marginVertical: 2,
                    }}
                  >
                    {c.scoreLabel}
                  </Text>
                ) : c.game ? (
                  <Text
                    style={{
                      ...theme.text.bodyStrong,
                      color: theme.colors.ink,
                      marginVertical: theme.space[2],
                    }}
                  >
                    {teamPairLabel(c.game.team1, board.names, board.grades, meId, meLabel, nameSep)}
                    {` ${vs} `}
                    {teamPairLabel(c.game.team2, board.names, board.grades, meId, meLabel, nameSep)}
                  </Text>
                ) : (
                  <Text
                    style={{
                      ...theme.text.caption,
                      color: theme.colors.inkMuted,
                      marginVertical: theme.space[2],
                    }}
                  >
                    {t('session.board.courtEmpty')}
                  </Text>
                )}
                {calling && c.calledAgoMin != null ? (
                  <Text style={{ ...theme.text.caption, color: theme.colors.warning }}>
                    {t('session.board.calledAgo', { n: c.calledAgoMin })}
                  </Text>
                ) : c.game && c.scoreLabel ? (
                  <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
                    {teamPairLabel(c.game.team1, board.names, board.grades, meId, meLabel, nameSep)}
                    {` ${vs} `}
                    {teamPairLabel(c.game.team2, board.names, board.grades, meId, meLabel, nameSep)}
                  </Text>
                ) : null}
                {isAdmin &&
                c.game &&
                (c.game.status === 'called' || c.game.status === 'playing') &&
                !closed ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('session.board.clearCourt')}
                    disabled={busy}
                    onPress={() => void run(() => clearCourt(c.game!.id, board.session.id))}
                    style={{ marginTop: theme.space[2], minHeight: 40, justifyContent: 'center' }}
                  >
                    <Text style={{ ...theme.text.caption, color: theme.colors.danger }}>
                      {t('session.board.clearCourt')}
                    </Text>
                  </Pressable>
                ) : null}
              </Pressable>
            );
          })}
        </View>

        <Text style={{ ...theme.text.bodyStrong, color: theme.colors.ink, fontSize: 16 }}>
          {t('session.board.waiting')}
          <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted, fontWeight: '500' }}>
            {` ${t('session.board.waitingMeta', { games: waitSum.games, solo: waitSum.solo })}`}
          </Text>
        </Text>

        <View
          style={{
            backgroundColor: theme.colors.surface,
            borderRadius: theme.radius.md,
            borderWidth: 1,
            borderColor: theme.colors.line,
            overflow: 'hidden',
          }}
        >
          {waiting.length === 0 ? (
            <View style={{ padding: theme.space[4] }}>
              <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
                {t('session.board.waitingEmpty')}
              </Text>
            </View>
          ) : (
            waiting.map((row, i) => {
              const line =
                row.kind === 'game' && row.game
                  ? `${teamPairLabel(row.game.team1, board.names, board.grades, meId, meLabel, nameSep)} ${vs} ${teamPairLabel(row.game.team2, board.names, board.grades, meId, meLabel, nameSep)}`
                  : row.queue
                    ? row.queue.user_ids
                        .map((uid) =>
                          teamPairLabel([uid], board.names, board.grades, meId, meLabel, nameSep),
                        )
                        .join(nameSep)
                    : '';
              const tag =
                row.kind === 'game' && row.game
                  ? t(sourceLabelKey(row.game.source))
                  : row.queue
                    ? t(sourceLabelKey(row.queue.mode))
                    : '';
              return (
                <View
                  key={row.key}
                  style={{
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    paddingVertical: theme.space[3],
                    paddingHorizontal: theme.space[3],
                    borderTopWidth: i === 0 ? 0 : 1,
                    borderTopColor: theme.colors.line,
                    backgroundColor: row.mine ? theme.colors.brandSoft : theme.colors.surface,
                    minHeight: theme.size.touchMin,
                  }}
                >
                  <Text style={{ ...theme.text.body, color: theme.colors.ink, flex: 1 }}>
                    <Text style={{ fontWeight: '700' }}>{row.rank}</Text>
                    {` · ${line}`}
                  </Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[2] }}>
                    <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>{tag}</Text>
                    {row.kind === 'queue' && row.queue && row.mine && !closed ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t('session.board.leaveQueue')}
                        disabled={busy}
                        onPress={() => void run(() => leaveQueue(row.queue!.id))}
                      >
                        <Text style={{ ...theme.text.caption, color: theme.colors.danger }}>
                          {t('session.board.leaveQueue')}
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>
                </View>
              );
            })
          )}
        </View>

        {isAdmin && !closed ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('session.board.close')}
            disabled={busy}
            onPress={() => void run(() => closeSession(board.session.id))}
            style={{ minHeight: theme.size.touchMin, justifyContent: 'center' }}
          >
            <Text style={{ ...theme.text.label, color: theme.colors.danger }}>{t('session.board.close')}</Text>
          </Pressable>
        ) : null}
      </ScrollView>

      {!closed ? (
        <BottomActionBar
          actions={
            !checkedIn
              ? [
                  {
                    label: t('session.board.checkIn'),
                    onPress: () => void run(() => checkIn(board.session.id)),
                    variant: 'primary',
                    disabled: busy,
                  },
                ]
              : [
                  {
                    label: t('session.board.checkOut'),
                    onPress: () => void run(() => checkOut(board.session.id)),
                    variant: 'secondary',
                    disabled: busy || status.state === 'resting',
                  },
                  {
                    label: t('session.board.enqueue'),
                    onPress: () => setEnqueueOpen(true),
                    variant: 'primary',
                    disabled: busy || status.state === 'resting',
                  },
                ]
          }
        />
      ) : null}

      <BottomSheet
        visible={enqueueOpen}
        title={t('session.board.enqueueTitle')}
        closeLabel={t('session.board.enqueueClose')}
        onClose={() => setEnqueueOpen(false)}
      >
        {(board.session.rules.queue_modes as QueueMode[]).map((mode) => (
          <Button
            key={mode}
            label={t(`session.board.mode.${mode}`)}
            variant="soft"
            disabled={busy}
            onPress={() => void onEnqueue(mode)}
          />
        ))}
      </BottomSheet>
    </View>
  );
}
