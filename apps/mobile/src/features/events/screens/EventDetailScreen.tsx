import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, Pressable, ScrollView, Text, View } from 'react-native';

import { deviceTimeZone, formatTimeLabel, utcToZoned } from '../../../lib/datetime';
import { getSiteUrl, getWebSiteUrl } from '../../../lib/env';
import { useOnline } from '../../../lib/platform';
import { shareText } from '../../../lib/platform/shareImage';
import { Badge } from '../../../ui/Badge';
import { Banner } from '../../../ui/Banner';
import { BottomActionBar } from '../../../ui/BottomActionBar';
import { LineIcon, type LineIconName } from '../../../ui/LineIcon';
import { ListRow } from '../../../ui/ListRow';
import { ProgressBar } from '../../../ui/ProgressBar';
import { ScreenHeader } from '../../../ui/ScreenHeader';
import { Skeleton } from '../../../ui/Skeleton';
import { useTheme } from '../../../ui/theme';
import { getClubSport } from '../../club/membersApi';
import { useClubStore } from '../../club/clubStore';
import type { SportCode } from '../../club/sport';
import { useAppOutbox } from '../../sync/appOutbox';
import { getOpenSessionForEvent } from '../../session/api';
import { canMakeTeams } from '../../teams/api';
import { cancelEvent, listScopeEvents, type ScopeEvent } from '../api';
import { ScopeSheet, type SheetScope } from '../components/ScopeSheet';
import {
  deadlineState,
  eventShareText,
  eventShareUrl,
  initialOf,
  optimisticRsvp,
  pairingAction,
  responseStatus,
  timeRangeLabel,
  visibleAttendees,
} from '../eventDetailView';
import { getEventDetail, subscribeEventRsvps, type RsvpStatus } from '../rsvpApi';
import { scopeCounts } from '../scopeForm';
import { submitRsvpViaOutbox } from '../submitRsvp';

type Detail = Awaited<ReturnType<typeof getEventDetail>>;
type Answer = Exclude<RsvpStatus, 'waitlist'>;

const KINDS = ['regular', 'tournament', 'social'] as const;

/** SCR-102 일정 상세 — 목업 EventDetail (FR-A05, FLOW-02, IMPLEMENTATION_GUIDE §5.2) */
export function EventDetailScreen() {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const { isOnline } = useOnline();
  const { enqueue, outbox, flush } = useAppOutbox();
  const { id } = useLocalSearchParams<{ id: string }>();
  const clubs = useClubStore((s) => s.clubs);
  const activeClubId = useClubStore((s) => s.activeClubId);
  const [canPair, setCanPair] = useState(false);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [queued, setQueued] = useState(false);
  /** 배드민턴 열린 게임판 (SCR-610·612, T-133) */
  const [sessionId, setSessionId] = useState<string | null>(null);
  /** 일정 클럽 종목(스토어 레이스 대비 DB 조회) */
  const [eventSport, setEventSport] = useState<SportCode | null>(null);
  // FR-A32 일정 취소 (SCR-403a 취소 범위)
  const [cancelAsk, setCancelAsk] = useState(false);
  const [scopeEvents, setScopeEvents] = useState<ScopeEvent[]>([]);

  // 일정의 club_id 기준(활성 클럽과 어긋나도 게임판 링크가 보이게)
  const club =
    (detail ? clubs.find((c) => c.id === detail.event.club_id) : undefined) ??
    clubs.find((c) => c.id === activeClubId);
  const isAdmin = club?.role === 'owner' || club?.role === 'admin';
  const sport = eventSport ?? club?.sport;
  const tz = deviceTimeZone();
  const locale = i18n?.language ?? 'ko';

  const reload = useCallback(async () => {
    if (!id) return;
    const next = await getEventDetail(id);
    setDetail(next);
    const fromStore = useClubStore
      .getState()
      .clubs.find((c) => c.id === next.event.club_id)?.sport;
    const resolved = fromStore ?? (await getClubSport(next.event.club_id));
    setEventSport(resolved);
    if (resolved === 'badminton') {
      const open = await getOpenSessionForEvent(id);
      setSessionId(open?.id ?? null);
    } else {
      setSessionId(null);
    }
  }, [id]);

  useEffect(() => {
    void reload().catch(() => setError(true));
  }, [reload]);

  // 연결되면 쌓인 응답을 보내고 상세를 맞춘다 (T-021c)
  useEffect(() => {
    if (!queued || !isOnline) return;
    let cancelled = false;
    void (async () => {
      await flush();
      if (cancelled) return;
      setQueued(false);
      try {
        await reload();
      } catch {
        if (!cancelled) setError(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [queued, isOnline, flush, reload]);

  useEffect(() => {
    if (!id) return;
    void canMakeTeams(id)
      .then(setCanPair)
      .catch(() => setCanPair(false));
  }, [id]);

  useEffect(() => {
    if (!id) return;
    return subscribeEventRsvps(id, () => {
      void reload().catch(() => setError(true));
    });
  }, [id, reload]);

  function back() {
    if (router.canGoBack?.()) router.back();
    else router.replace('/(tabs)/home' as Href);
  }

  async function respond(status: Answer) {
    if (!id || !detail) return;
    const prev = detail;
    setBusy(true);
    setError(false);
    setQueued(false);
    setDetail(optimisticRsvp(detail, status));
    // T-021c: 오프라인에서도 응답이 사라지지 않게 아웃박스를 거친다 (FR-A05)
    const sent = await submitRsvpViaOutbox({
      eventId: id,
      status,
      isOnline,
      enqueue,
      remove: (itemId) => outbox.remove(itemId),
    });
    if (sent.outcome === 'sent') {
      setDetail((d) =>
        d
          ? {
              ...d,
              my_rsvp: {
                status: sent.result.status,
                waitlist_pos: sent.result.waitlist_pos ?? null,
              },
            }
          : d,
      );
      try {
        await reload();
      } catch {
        setError(true);
      }
    } else if (sent.outcome === 'queued') {
      setQueued(true);
    } else {
      setDetail(prev);
      setError(true);
    }
    setBusy(false);
  }

  function askCancel() {
    const seriesId = detail?.event.series_id;
    setCancelAsk(true);
    if (seriesId) {
      void listScopeEvents(seriesId, new Date())
        .then(setScopeEvents)
        .catch(() => setScopeEvents([]));
    }
  }

  async function confirmCancel(scope: SheetScope, reason: string) {
    if (!id) return;
    setBusy(true);
    setError(false);
    try {
      const res = await cancelEvent(id, scope === 'cancelFollowing' ? 'following' : 'this', reason);
      setCancelAsk(false);
      setNotice(
        res.cancelled > 1
          ? t('events.detail.cancelledMany', { count: res.cancelled })
          : t('events.detail.cancelledDone'),
      );
      await reload();
    } catch {
      setCancelAsk(false);
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  if (!detail) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
        <ScreenHeader title={t('events.detail.header')} leading={{ kind: 'back', label: t('events.detail.back'), onPress: back }} />
        <View style={{ padding: theme.space[4], gap: theme.space[4] }}>
          {error ? (
            <Banner tone="danger" message={t('events.detail.loadError')} />
          ) : (
            <>
              <Skeleton height={theme.space[8]} />
              <Skeleton height={theme.size.buttonLg * 3} />
              <Skeleton height={theme.size.buttonLg * 3} />
            </>
          )}
        </View>
      </View>
    );
  }

  const ev = detail.event;
  const mine = detail.my_rsvp?.status;
  const when = timeRangeLabel(ev.starts_at, ev.ends_at, tz, locale);
  const deadline = deadlineState(ev.rsvp_deadline, Date.now(), tz, locale);
  const closed = deadline?.closed ?? false;
  const pairing = pairingAction({ sport, canPair, sheetStatus: detail.team_sheet_status });
  const cancelled = Boolean(ev.cancelled_at);
  const upcoming = new Date(ev.starts_at).getTime() > Date.now();
  const status = cancelled
    ? { key: 'events.detail.status.cancelled', tone: 'muted' as const, params: undefined }
    : responseStatus(mine, detail.my_rsvp?.waitlist_pos, closed);
  const { shown, more } = visibleAttendees(detail.going, expanded);
  const kind = (KINDS as readonly string[]).includes(ev.kind) ? ev.kind : 'regular';
  const facilitator = detail.facilitators[0];

  async function share() {
    // FR-A12 / T-026: EXPO_PUBLIC_WEB_URL 있으면 `/e/{id}` OG, 없으면 웹앱 `/event/{id}`
    const url = eventShareUrl(getWebSiteUrl(), getSiteUrl(), ev.id);
    const text = eventShareText({
      clubName: club?.name ?? '',
      title: ev.title,
      when,
      place: ev.place_name,
      url,
      rsvpLine: t('events.detail.shareRsvp'),
    });
    const result = await shareText(ev.title, text, url);
    setNotice(
      result === 'copied'
        ? t('events.detail.shareCopied')
        : result === 'failed'
          ? t('events.detail.shareFailed')
          : null,
    );
  }

  function go(path: string) {
    router.push(`/event/${ev.id}${path}` as Href);
  }

  const link = (label: string, onPress: () => void) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={{ minHeight: theme.size.touchMin, justifyContent: 'center', paddingLeft: theme.space[2] }}
    >
      <Text style={{ ...theme.text.label, color: theme.colors.brandText }}>{label}</Text>
    </Pressable>
  );

  const infoRow = (icon: LineIconName, text: string, opts: { first?: boolean; tone?: 'warning'; trailing?: ReactNode } = {}) => (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space[3],
        minHeight: theme.size.touchMin + theme.space[1],
        borderTopWidth: opts.first ? 0 : 1,
        borderTopColor: theme.colors.line,
      }}
    >
      <LineIcon name={icon} color={opts.tone === 'warning' ? theme.colors.warning : theme.colors.inkMuted} />
      <Text
        style={{
          ...(opts.tone === 'warning' ? theme.text.bodyStrong : theme.text.body),
          color: opts.tone === 'warning' ? theme.colors.warning : theme.colors.ink,
          flex: 1,
        }}
      >
        {text}
      </Text>
      {opts.trailing}
    </View>
  );

  const card = { backgroundColor: theme.colors.surface, borderRadius: theme.radius.md } as const;

  // FLOW-03: 운영진은 명단/QR 표시(SCR-404), 회원은 QR 스캔(SCR-405) — T-022a
  const actionRows: { label: string; onPress: () => void }[] = [
    ...(isAdmin ? [{ label: t('events.detail.attendance'), onPress: () => go('/attendance') }] : []),
    ...(!cancelled ? [{ label: t('events.detail.scanQr'), onPress: () => router.push('/scan' as Href) }] : []),
    ...(isAdmin && !cancelled ? [{ label: t('events.detail.edit'), onPress: () => go('/edit') }] : []),
    ...(isAdmin && !cancelled && !facilitator
      ? [{ label: t('events.detail.assignFacilitator'), onPress: () => go('/edit') }]
      : []),
    ...(isAdmin && !cancelled && upcoming ? [{ label: t('events.detail.cancel'), onPress: askCancel }] : []),
  ];
  const pivotDate = utcToZoned(ev.starts_at, tz).date;
  const responders = detail.going_count + detail.waitlist_count + detail.maybe_count;
  const tournamentRows: { label: string; href: string }[] =
    ev.kind === 'tournament'
      ? [
          { label: t('events.detail.standings'), href: `/tournament/${ev.id}` },
          ...(isAdmin
            ? [
                { label: t('handicap.event.title'), href: `/tournament/${ev.id}/handicaps` },
                { label: t('events.detail.bulkResults'), href: `/event/${ev.id}/bulk-results` },
                { label: t('awards.preview.title'), href: `/tournament/${ev.id}/awards` },
              ]
            : [{ label: t('awards.result.title'), href: `/tournament/${ev.id}/awards` }]),
        ]
      : [];

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <ScreenHeader
        title={t('events.detail.header')}
        leading={{ kind: 'back', label: t('events.detail.back'), onPress: back }}
        trailing={{
          label: t('events.detail.share'),
          onPress: () => void share(),
          icon: <LineIcon name="share" color={theme.colors.ink} />,
        }}
      />
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: theme.space[4],
          paddingVertical: theme.space[6],
          gap: theme.space[4],
        }}
      >
        <View style={{ gap: theme.space[2], alignItems: 'flex-start' }}>
          <View style={{ flexDirection: 'row', gap: theme.space[2] }}>
            <Badge label={t(`events.kind.${kind}`)} variant="brand-soft" />
            {cancelled ? <Badge label={t('events.cancelledBadge')} /> : null}
          </View>
          <Text
            accessibilityRole="header"
            style={{
              ...theme.text.title,
              color: cancelled ? theme.colors.inkMuted : theme.colors.ink,
              textDecorationLine: cancelled ? 'line-through' : 'none',
            }}
          >
            {ev.title}
          </Text>
        </View>

        {cancelled ? (
          <Banner
            tone="warning"
            message={
              ev.cancel_reason
                ? t('events.detail.cancelledReason', { reason: ev.cancel_reason })
                : t('events.detail.cancelledBanner')
            }
          />
        ) : null}

        {notice ? <Banner tone="info" message={notice} /> : null}
        {error ? <Banner tone="danger" message={t('events.detail.error')} /> : null}
        {queued ? <Banner tone="warning" message={t('events.detail.queued')} /> : null}

        <View style={{ ...card, paddingHorizontal: theme.space[4], paddingVertical: theme.space[1] }}>
          {infoRow('calendar', when, { first: true })}
          {ev.place_name
            ? infoRow('pin', ev.place_name, {
                trailing: ev.place_url ? link(t('events.detail.map'), () => void Linking.openURL(ev.place_url!)) : null,
              })
            : null}
          {ev.course_name
            ? infoRow('pin', t('events.detail.course', { name: ev.course_name }))
            : null}
          {ev.tee_time
            ? infoRow(
                'clock',
                t('events.detail.teeOff', {
                  time: formatTimeLabel(utcToZoned(ev.tee_time, tz).time, locale),
                }),
              )
            : null}
          {deadline
            ? infoRow(
                'clock',
                t(closed ? 'events.detail.deadlineClosed' : 'events.detail.deadline', { datetime: deadline.label }),
                { tone: closed ? undefined : 'warning' },
              )
            : null}
          {infoRow(
            'person',
            facilitator
              ? detail.facilitators.length > 1
                ? t('events.detail.facilitatorMany', { name: facilitator.name, count: detail.facilitators.length - 1 })
                : t('events.detail.facilitator', { name: facilitator.name })
              : t('events.detail.noFacilitator'),
            {
              trailing: (() => {
                if (sport === 'badminton' && !cancelled) {
                  if (sessionId) {
                    return link(t('events.detail.sessionOpen'), () =>
                      router.push(`/session/${sessionId}` as Href),
                    );
                  }
                  if (isAdmin) {
                    return link(t('events.detail.sessionCreate'), () =>
                      router.push(`/session/new?eventId=${ev.id}` as Href),
                    );
                  }
                  return null;
                }
                return pairing ? link(t(pairing.labelKey), () => go(`/${pairing.path}`)) : null;
              })(),
            },
          )}
        </View>

        <View style={{ ...card, padding: theme.space[4], gap: theme.space[2] }}>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: theme.space[2] }}>
            <Text style={{ ...theme.text.heading, color: theme.colors.ink, flexShrink: 1 }}>
              {t('events.detail.goingCount', { count: detail.going_count })}
              <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
                {ev.capacity != null
                  ? t('events.detail.capacity', { count: ev.capacity })
                  : t('events.detail.noCapacity')}
              </Text>
            </Text>
            <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
              {t('events.detail.otherCounts', { maybe: detail.maybe_count, notGoing: detail.not_going_count })}
            </Text>
          </View>
          {ev.capacity != null ? (
            <ProgressBar
              value={detail.going_count / Math.max(1, ev.capacity)}
              accessibilityLabel={t('events.detail.progressLabel', { count: detail.going_count, capacity: ev.capacity })}
            />
          ) : null}
          {detail.waitlist_count > 0 ? (
            <Text style={{ ...theme.text.caption, color: theme.colors.warning }}>
              {t('events.detail.waitlistCount', { count: detail.waitlist_count })}
            </Text>
          ) : null}
          {detail.going.length === 0 ? (
            <Text style={{ ...theme.text.body, color: theme.colors.inkMuted, marginTop: theme.space[2] }}>
              {t('events.detail.noAttendees')}
            </Text>
          ) : (
            <View
              accessibilityLabel={t('events.detail.attendees')}
              style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: theme.space[2], rowGap: theme.space[2] }}
            >
              {shown.map((p) => (
                <View key={p.user_id} style={{ width: `${100 / 6}%`, alignItems: 'center', gap: theme.space[1] }}>
                  <View
                    accessibilityElementsHidden
                    importantForAccessibility="no-hide-descendants"
                    style={{
                      width: theme.size.avatarMd,
                      height: theme.size.avatarMd,
                      borderRadius: theme.radius.pill,
                      backgroundColor: theme.colors.brandSoft,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Text style={{ ...theme.text.label, color: theme.colors.brandText }}>{initialOf(p.name)}</Text>
                  </View>
                  <Text numberOfLines={1} style={{ ...theme.text.tabLabel, color: theme.colors.inkMuted }}>
                    {p.name}
                  </Text>
                </View>
              ))}
            </View>
          )}
          {more > 0 || expanded ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={expanded ? t('events.detail.showLess') : t('events.detail.showMore', { count: more })}
              onPress={() => setExpanded((v) => !v)}
              style={{ minHeight: theme.size.touchMin, alignItems: 'center', justifyContent: 'center' }}
            >
              <Text style={{ ...theme.text.label, color: theme.colors.brandText }}>
                {expanded ? t('events.detail.showLess') : t('events.detail.showMore', { count: more })}
              </Text>
            </Pressable>
          ) : null}
        </View>

        {tournamentRows.length > 0 ? (
          <View style={{ ...card, overflow: 'hidden' }} accessibilityLabel={t('events.detail.tournamentMenu')}>
            <Text style={{ ...theme.text.heading, color: theme.colors.ink, padding: theme.space[4], paddingBottom: theme.space[2] }}>
              {t('events.detail.tournamentMenu')}
            </Text>
            {tournamentRows.map((r) => (
              <ListRow key={r.href} title={r.label} onPress={() => router.push(r.href as Href)} />
            ))}
          </View>
        ) : null}

        {actionRows.length > 0 ? (
          <View style={{ ...card, overflow: 'hidden' }}>
            {actionRows.map((r) => (
              <ListRow key={r.label} title={r.label} onPress={r.onPress} />
            ))}
          </View>
        ) : null}
      </ScrollView>
      <BottomActionBar
        status={status ? { text: t(status.key, status.params ?? {}), tone: status.tone } : undefined}
        actions={(['going', 'not_going', 'maybe'] as const).map((s) => ({
          label: t(`events.detail.${s === 'not_going' ? 'notGoing' : s}`),
          onPress: () => void respond(s),
          variant: mine === s ? 'primary' : 'secondary',
          selected: mine === s,
          disabled: busy || closed || cancelled,
        }))}
      />
      <ScopeSheet
        visible={cancelAsk}
        mode="cancel"
        isSeries={Boolean(ev.series_id)}
        pivotDate={pivotDate}
        scopes={['this', 'cancelFollowing']}
        countsFor={(scope) =>
          ev.series_id
            ? scopeCounts(scopeEvents, ev.id, scope === 'cancelFollowing' ? 'cancelFollowing' : 'this')
            : { count: 1, kept: 0, notify: responders }
        }
        busy={busy}
        onClose={() => setCancelAsk(false)}
        onConfirm={(scope, reason) => void confirmCancel(scope, reason)}
      />
    </View>
  );
}
