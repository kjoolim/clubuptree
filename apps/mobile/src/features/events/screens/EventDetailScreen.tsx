import { router, useFocusEffect, useLocalSearchParams, type Href } from "expo-router";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Linking, Pressable, ScrollView, Text, View } from "react-native";

import { deviceTimeZone, utcToZoned } from "../../../lib/datetime";
import { getSiteUrl, getWebSiteUrl } from "../../../lib/env";
import { useOnline } from "../../../lib/platform";
import { shareText } from "../../../lib/platform/shareImage";
import { Badge } from "../../../ui/Badge";
import { Banner } from "../../../ui/Banner";
import { LineIcon, type LineIconName } from "../../../ui/LineIcon";
import { ListRow } from "../../../ui/ListRow";
import { ProgressBar } from "../../../ui/ProgressBar";
import { ScreenHeader } from "../../../ui/ScreenHeader";
import { SectionLabel } from "../../../ui/SectionLabel";
import { Skeleton } from "../../../ui/Skeleton";
import { useTheme } from "../../../ui/theme";
import { fontFamily, tabularNums } from "../../../ui/tokens";
import { getClubSport, listClubMembers } from "../../club/membersApi";
import { useClubStore } from "../../club/clubStore";
import type { SportCode } from "../../club/sport";
import { useAppOutbox } from "../../sync/appOutbox";
import { getOpenSessionForEvent } from "../../session/api";
import { canMakeTeams } from "../../teams/api";
import { cancelEvent, listScopeEvents, type ScopeEvent } from "../api";
import { RsvpResponseBar } from "../components/RsvpResponseBar";
import { ScopeSheet, type SheetScope } from "../components/ScopeSheet";
import {
  deadlineState,
  eventShareText,
  eventShareUrl,
  initialOf,
  optimisticRsvp,
  pairingAction,
  placeDetailLine,
  responseStatus,
  timeRangeLabel,
  visibleAttendees,
} from "../eventDetailView";
import { noteFirstRsvpCompleted } from "../../install/installPromptStorage";
import { EventMealCheckPanel } from "../components/EventMealCheckPanel";
import { EventRsvpRoster } from "../components/EventRsvpRoster";
import {
  canManageAttendance,
  getEventDetail,
  listEventRsvpRoster,
  setMemberRsvp,
  subscribeEventRsvps,
  type EventRsvpRosterMember,
  type RsvpStatus,
} from "../rsvpApi";
import { scopeCounts } from "../scopeForm";
import { submitRsvpViaOutbox } from "../submitRsvp";
import { lateCancelMemberNotice } from "@clubuptree/core";

import { formatAmountComma } from "../../settlement/amountFormat";
import {
  getClubLateCancelSettings,
  getClubSettlementSettings,
  getEventPrepaidDetail,
  listEventItemRsvps,
  listEventItems,
  requestLateCancelSubstitute,
  setMemberItemRsvp,
  type ClubLateCancelSettings,
  type ClubSettlementSettingsRow,
  type EventItem,
  type EventItemRsvpRow,
  type MyPrepaidPayment,
} from "../../settlement/api";
import { LateCancelConfirmSheet } from "../../settlement/components/LateCancelConfirmSheet";
import { evaluateLateCancelGate, type LateCancelGateResult } from "../../settlement/lateCancelGate";
import { prepaidStatusLabelKey } from "../../settlement/prepaidMemberLabel";
import { transferStatusLabelKey } from "../../settlement/mySettlementSummary";

type Detail = Awaited<ReturnType<typeof getEventDetail>>;
type Answer = Exclude<RsvpStatus, "waitlist">;

const KINDS = ["regular", "tournament", "social"] as const;

/** SCR-102 일정 상세 — 리프레시 EventDetail (T-211, FR-A05, FLOW-02) */
export function EventDetailScreen() {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const { isOnline } = useOnline();
  const { enqueue, outbox, flush } = useAppOutbox();
  const { id } = useLocalSearchParams<{ id: string }>();
  const clubs = useClubStore((s) => s.clubs);
  const activeClubId = useClubStore((s) => s.activeClubId);
  const [canPair, setCanPair] = useState(false);
  /** CLU-162: 운영진·진행자만 회원별 대리 응답 명부 */
  const [canManageRsvp, setCanManageRsvp] = useState(false);
  const [rsvpRoster, setRsvpRoster] = useState<EventRsvpRosterMember[]>([]);
  const [mealItems, setMealItems] = useState<EventItem[]>([]);
  const [mealRosters, setMealRosters] = useState<Record<string, EventItemRsvpRow[]>>({});
  const [notJoinedIds, setNotJoinedIds] = useState<Set<string>>(new Set());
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
  /** 연속 일정 이동 시 이전 reload 응답이 새 id를 덮지 않게 (#181) */
  const idRef = useRef(id);
  idRef.current = id;
  /** 포커스 세대: 블러·재포커스 시 이전 in-flight 응답이 새 상세를 덮지 않게 (CLU-170 A1) */
  const reloadGenRef = useRef(0);
  /** 본문 [응답 수정] → 하단 바 다시 펼침 (CLU-163) */
  const [rsvpExpandToken, setRsvpExpandToken] = useState(0);
  /** CLU-186 PR2: 선입금 칩 · 임박 취소 확인 시트 */
  const [myPrepaid, setMyPrepaid] = useState<MyPrepaidPayment | null>(null);
  const [lateSettings, setLateSettings] = useState<ClubLateCancelSettings | null>(null);
  const [clubSettlement, setClubSettlement] = useState<ClubSettlementSettingsRow | null>(null);
  const [lateGate, setLateGate] = useState<Extract<LateCancelGateResult, { needed: true }> | null>(
    null,
  );
  const [lateSheetOpen, setLateSheetOpen] = useState(false);

  // 일정의 club_id 기준(활성 클럽과 어긋나도 게임판 링크가 보이게)
  const club =
    (detail ? clubs.find((c) => c.id === detail.event.club_id) : undefined) ??
    clubs.find((c) => c.id === activeClubId);
  const isAdmin = club?.role === "owner" || club?.role === "admin";
  const sport = eventSport ?? club?.sport;
  const tz = deviceTimeZone();
  const locale = i18n?.language ?? "ko";

  const reload = useCallback(
    async (gen?: number) => {
      if (!id) return;
      const eventId = id;
      const runGen = gen ?? reloadGenRef.current;
      const stillCurrent = () => eventId === idRef.current && runGen === reloadGenRef.current;
      const next = await getEventDetail(eventId);
      // 일정 id·포커스 세대가 바뀌는 동안 이전 요청이 끝나면 덮어쓰지 않는다
      if (!stillCurrent()) return;
      setDetail(next);
      const [prepaidDetail, cancelSettings, settlementSettings] = await Promise.all([
        getEventPrepaidDetail(eventId).catch(() => null),
        getClubLateCancelSettings(next.event.club_id).catch(() => null),
        getClubSettlementSettings(next.event.club_id).catch(() => null),
      ]);
      if (!stillCurrent()) return;
      setMyPrepaid(prepaidDetail?.my_payment ?? null);
      setLateSettings(cancelSettings);
      setClubSettlement(settlementSettings);
      const manage = await canManageAttendance(eventId).catch(() => false);
      if (!stillCurrent()) return;
      setCanManageRsvp(manage);
      if (manage) {
        const roster = await listEventRsvpRoster(eventId).catch(
          () => [] as EventRsvpRosterMember[],
        );
        if (!stillCurrent()) return;
        setRsvpRoster(roster);
        const items = await listEventItems(eventId).catch(() => [] as EventItem[]);
        if (!stillCurrent()) return;
        const meals = items.filter((item) => item.kind === "lunch" || item.kind === "dinner");
        setMealItems(meals);
        if (meals.length > 0) {
          const pairs = await Promise.all(
            meals.map(
              async (item) => [item.id, await listEventItemRsvps(item.id).catch(() => [])] as const,
            ),
          );
          if (!stillCurrent()) return;
          const next: Record<string, EventItemRsvpRow[]> = {};
          for (const [itemId, rows] of pairs) next[itemId] = rows;
          setMealRosters(next);
        } else {
          setMealRosters({});
        }
      } else {
        setRsvpRoster([]);
        setMealItems([]);
        setMealRosters({});
      }
      const clubMembers = await listClubMembers(next.event.club_id).catch(() => []);
      if (!stillCurrent()) return;
      setNotJoinedIds(new Set(clubMembers.filter((m) => m.is_placeholder).map((m) => m.user_id)));
      const fromStore = useClubStore
        .getState()
        .clubs.find((c) => c.id === next.event.club_id)?.sport;
      const resolved = fromStore ?? (await getClubSport(next.event.club_id));
      if (!stillCurrent()) return;
      setEventSport(resolved);
      if (resolved === "badminton") {
        const open = await getOpenSessionForEvent(eventId);
        if (!stillCurrent()) return;
        setSessionId(open?.id ?? null);
      } else {
        setSessionId(null);
      }
      // 편짜기 권한도 같이 맞춘다(진행자 지정 후 복귀)
      try {
        const pair = await canMakeTeams(eventId);
        if (!stillCurrent()) return;
        setCanPair(pair);
      } catch {
        if (stillCurrent()) setCanPair(false);
      }
    },
    [id],
  );

  // 같은 포커스 세대·일정에 대한 RSVP·flush 중복만 합친다. 포커스가 바뀌면 새 조회.
  const reloadInFlight = useRef<{ eventId: string; gen: number; promise: Promise<void> } | null>(
    null,
  );
  const reloadSafe = useCallback(() => {
    if (!id) return Promise.resolve();
    const eventId = id;
    const gen = reloadGenRef.current;
    if (reloadInFlight.current?.eventId === eventId && reloadInFlight.current.gen === gen) {
      return reloadInFlight.current.promise;
    }
    const pending = reload(gen)
      .catch((err: unknown) => {
        if (eventId === idRef.current && gen === reloadGenRef.current) setError(true);
        throw err;
      })
      .finally(() => {
        if (reloadInFlight.current?.promise === pending) reloadInFlight.current = null;
      });
    reloadInFlight.current = { eventId, gen, promise: pending };
    return pending;
  }, [id, reload]);

  // Expo Router 스택: /edit·/groups·/teams·/attendance 갔다 와도 마운트는 유지되므로
  // 포커스 복귀마다 다시 불러온다 (진행자·조편성 상태). team_sheets·event_facilitators
  // 전용 realtime 채널은 마이그레이션이 필요해 이 PR에서는 만들지 않는다.
  // 블러 시 세대를 올려, 편집 중 시작된 in-flight가 저장 후 새 조회를 덮지 않게 한다.
  useFocusEffect(
    useCallback(() => {
      let alive = true;
      reloadGenRef.current += 1;
      reloadInFlight.current = null;
      setError(false);
      void reloadSafe().catch(() => {
        if (alive) setError(true);
      });
      return () => {
        alive = false;
        reloadGenRef.current += 1;
        reloadInFlight.current = null;
      };
    }, [reloadSafe]),
  );

  // 연결되면 쌓인 응답을 보내고 상세를 맞춘다 (T-021c)
  useEffect(() => {
    if (!queued || !isOnline) return;
    let cancelled = false;
    void (async () => {
      await flush();
      if (cancelled) return;
      setQueued(false);
      try {
        await reloadSafe();
      } catch {
        if (!cancelled) setError(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [queued, isOnline, flush, reloadSafe]);

  useEffect(() => {
    if (!id) return;
    return subscribeEventRsvps(id, () => {
      void reloadSafe().catch(() => setError(true));
    });
  }, [id, reloadSafe]);

  function back() {
    if (router.canGoBack?.()) router.back();
    else router.replace("/(tabs)/home" as Href);
  }

  async function doRespond(status: Answer, opts?: { requestSubstitute?: boolean }) {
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
    if (sent.outcome === "sent") {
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
      if (opts?.requestSubstitute && status === "not_going") {
        await requestLateCancelSubstitute(id).catch(() => undefined);
      }
      // FR-A17 / FLOW-16: 첫 참석 응답 직후 홈 화면 추가 안내 (SCR-508)
      void noteFirstRsvpCompleted();
      try {
        await reload();
      } catch {
        setError(true);
      }
    } else if (sent.outcome === "queued") {
      setQueued(true);
    } else {
      setDetail(prev);
      setError(true);
    }
    setBusy(false);
  }

  async function respond(status: Answer) {
    if (!id || !detail) return;
    const wasGoing = detail.my_rsvp?.status === "going" || detail.my_rsvp?.status === "waitlist";
    if (status === "not_going" && wasGoing && lateSettings) {
      const gate = evaluateLateCancelGate({
        startsAt: detail.event.starts_at,
        settings: lateSettings,
        baseAmount: myPrepaid?.amount ?? 0,
      });
      if (gate.needed) {
        setLateGate(gate);
        setLateSheetOpen(true);
        return;
      }
    }
    await doRespond(status);
  }

  /** CLU-162·CLU-210: 참석 현황에서 운영자가 회원 응답을 대신 고름. 정원·대기는 서버가 그대로 처리 */
  async function setMemberAnswer(memberId: string, status: Answer) {
    if (!id) return;
    setBusy(true);
    setError(false);
    try {
      await setMemberRsvp(id, memberId, status);
      await reload();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  async function toggleMealGoing(item: EventItem, row: EventItemRsvpRow, attending: boolean) {
    setBusy(true);
    setError(false);
    try {
      await setMemberItemRsvp(
        item.id,
        row.user_id,
        attending,
        attending ? row.guest_count : 0,
        attending ? row.guest_names : [],
      );
      await reload();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  /** 미응답 회원을 일정 참석으로 바꾸고 식사 항목을 기본 체크 (set_member_item_rsvp) */
  async function checkUnansweredMeal(item: EventItem, member: EventRsvpRosterMember) {
    setBusy(true);
    setError(false);
    try {
      await setMemberItemRsvp(item.id, member.user_id, true, 0, []);
      await reload();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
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
      const res = await cancelEvent(id, scope === "cancelFollowing" ? "following" : "this", reason);
      setCancelAsk(false);
      setNotice(
        res.cancelled > 1
          ? t("events.detail.cancelledMany", { count: res.cancelled })
          : t("events.detail.cancelledDone"),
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
        <ScreenHeader
          title={t("events.detail.header")}
          leading={{ kind: "back", label: t("events.detail.back"), onPress: back }}
        />
        <View style={{ padding: theme.space[4], gap: theme.space[4] }}>
          {error ? (
            <Banner tone="danger" message={t("events.detail.loadError")} />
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
    ? { key: "events.detail.status.cancelled", tone: "muted" as const, params: undefined }
    : responseStatus(mine, detail.my_rsvp?.waitlist_pos, closed);
  const { shown, more } = visibleAttendees(detail.going, expanded);
  const kind = (KINDS as readonly string[]).includes(ev.kind) ? ev.kind : "regular";
  const facilitator = detail.facilitators[0];
  const placeSub = placeDetailLine({
    courseName: ev.course_name,
    teeTime: ev.tee_time,
    tz,
    locale,
    courseLabel: (name) => t("events.detail.course", { name }),
    teeLabel: (time) => t("events.detail.teeOff", { time }),
  });

  async function share() {
    // FR-A12 / T-026: EXPO_PUBLIC_WEB_URL 있으면 `/e/{id}` OG, 없으면 웹앱 `/event/{id}`
    const url = eventShareUrl(getWebSiteUrl(), getSiteUrl(), ev.id);
    const text = eventShareText({
      clubName: club?.name ?? "",
      title: ev.title,
      when,
      place: ev.place_name,
      url,
      rsvpLine: t("events.detail.shareRsvp"),
    });
    const result = await shareText(ev.title, text, url);
    setNotice(
      result === "copied"
        ? t("events.detail.shareCopied")
        : result === "failed"
          ? t("events.detail.shareFailed")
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
      style={{
        minHeight: theme.size.touchMin,
        justifyContent: "center",
        paddingLeft: theme.space[2],
      }}
    >
      <Text
        style={{
          ...theme.text.caption,
          fontFamily: fontFamily.semibold,
          color: theme.colors.brandText,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );

  const infoRow = (
    icon: LineIconName,
    text: string,
    opts: {
      first?: boolean;
      tone?: "warning";
      trailing?: ReactNode;
      subtitle?: string | null;
      last?: boolean;
    } = {},
  ) => (
    <View
      style={{
        flexDirection: "row",
        alignItems: opts.subtitle ? "flex-start" : "center",
        gap: theme.space[3] + 2,
        paddingVertical: theme.space[3] + 2,
        paddingHorizontal: theme.space[4],
        borderTopWidth: opts.first ? 0 : 1,
        borderTopColor: theme.colors.lineSoft,
      }}
    >
      <View style={{ marginTop: opts.subtitle ? 2 : 0 }}>
        <LineIcon
          name={icon}
          color={opts.tone === "warning" ? theme.colors.warning : theme.colors.inkMuted}
        />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text
          style={{
            ...theme.text.label,
            fontSize: Math.round(15 * theme.textScale),
            lineHeight: Math.round(22 * theme.textScale),
            color: opts.tone === "warning" ? theme.colors.warning : theme.colors.ink,
          }}
        >
          {opts.tone === "warning" ? null : null}
          {text}
        </Text>
        {opts.subtitle ? (
          <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
            {opts.subtitle}
          </Text>
        ) : null}
      </View>
      {opts.trailing}
    </View>
  );

  const card = {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.card,
    borderWidth: 1,
    borderColor: theme.colors.line,
  } as const;

  // FLOW-03: 운영진은 명단/QR 표시(SCR-404), 회원은 QR 스캔(SCR-405) — T-022a
  // 월례회 도구 2×2는 순위·핸디·일괄·시상 고정(T-021a E2E). 조편성은 운영 목록으로.
  const actionRows: { label: string; onPress: () => void }[] = [
    ...(ev.kind === "tournament" && pairing
      ? [{ label: t(pairing.labelKey), onPress: () => go(`/${pairing.path}`) }]
      : []),
    ...(isAdmin
      ? [{ label: t("events.detail.attendance"), onPress: () => go("/attendance") }]
      : []),
    ...(!cancelled
      ? [{ label: t("events.detail.scanQr"), onPress: () => router.push("/scan" as Href) }]
      : []),
    ...(isAdmin && !cancelled
      ? [{ label: t("events.detail.edit"), onPress: () => go("/edit") }]
      : []),
    ...(!cancelled ? [{ label: t("events.detail.items"), onPress: () => go("/items") }] : []),
    ...(isAdmin && !cancelled && !facilitator
      ? [{ label: t("events.detail.assignFacilitator"), onPress: () => go("/facilitators") }]
      : []),
    ...(isAdmin && !cancelled && upcoming
      ? [{ label: t("events.detail.cancel"), onPress: askCancel }]
      : []),
  ];
  const pivotDate = utcToZoned(ev.starts_at, tz).date;
  const responders = detail.going_count + detail.waitlist_count + detail.maybe_count;

  // 리프레시 월례회 도구 2×2 (골프 대회) / 족구·배드민턴은 편짜기·세션
  const toolCells: { label: string; onPress: () => void }[] = [];
  if (ev.kind === "tournament") {
    toolCells.push({
      label: t("events.detail.standings"),
      onPress: () => router.push(`/tournament/${ev.id}` as Href),
    });
    if (isAdmin) {
      toolCells.push({
        label: t("handicap.event.title"),
        onPress: () => router.push(`/tournament/${ev.id}/handicaps` as Href),
      });
      toolCells.push({
        label: t("events.detail.bulkResults"),
        onPress: () => router.push(`/event/${ev.id}/bulk-results` as Href),
      });
      toolCells.push({
        label: t("awards.preview.title"),
        onPress: () => router.push(`/tournament/${ev.id}/awards` as Href),
      });
    } else {
      toolCells.push({
        label: t("awards.result.title"),
        onPress: () => router.push(`/tournament/${ev.id}/awards` as Href),
      });
    }
  } else if (pairing) {
    toolCells.push({ label: t(pairing.labelKey), onPress: () => go(`/${pairing.path}`) });
  }
  if (sport === "badminton" && !cancelled) {
    if (sessionId) {
      toolCells.push({
        label: t("events.detail.sessionOpen"),
        onPress: () => router.push(`/session/${sessionId}` as Href),
      });
    } else if (isAdmin) {
      toolCells.push({
        label: t("events.detail.sessionCreate"),
        onPress: () => router.push(`/session/new?eventId=${ev.id}` as Href),
      });
    }
  }

  const tools = toolCells.slice(0, 4);

  const statusBar =
    status == null
      ? undefined
      : status.params?.xp != null
        ? {
            text: t(`${status.key}Base`, status.params),
            tone: status.tone,
            xpLabel: t("events.detail.status.xp", { xp: status.params.xp }),
          }
        : { text: t(status.key, status.params ?? {}), tone: status.tone };

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <ScreenHeader
        title={t("events.detail.header")}
        leading={{ kind: "back", label: t("events.detail.back"), onPress: back }}
        trailing={{
          label: t("events.detail.share"),
          onPress: () => void share(),
          icon: <LineIcon name="share" color={theme.colors.ink} />,
        }}
      />
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: theme.space[4] + theme.space[1],
          paddingVertical: theme.space[4],
          // 접이식 응답 바가 마지막 카드를 가리지 않게
          paddingBottom: theme.space[8],
          gap: theme.space[4],
        }}
      >
        <View style={{ gap: theme.space[1] + 2 }}>
          <View style={{ flexDirection: "row", gap: theme.space[2], alignItems: "center" }}>
            <SectionLabel
              tone="accent"
              uppercase={false}
              accessibilityLabel={t(`events.kind.${kind}`)}
            >
              {t(`events.kind.${kind}`)}
            </SectionLabel>
            {cancelled ? <Badge label={t("events.cancelledBadge")} /> : null}
          </View>
          <Text
            accessibilityRole="header"
            style={{
              fontFamily: fontFamily.bold,
              fontSize: Math.round(28 * theme.textScale),
              lineHeight: Math.round(34 * theme.textScale),
              letterSpacing: -0.3,
              color: cancelled ? theme.colors.inkMuted : theme.colors.ink,
              textDecorationLine: cancelled ? "line-through" : "none",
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
                ? t("events.detail.cancelledReason", { reason: ev.cancel_reason })
                : t("events.detail.cancelledBanner")
            }
          />
        ) : null}

        {notice ? <Banner tone="info" message={notice} /> : null}
        {error ? <Banner tone="danger" message={t("events.detail.error")} /> : null}
        {queued ? <Banner tone="warning" message={t("events.detail.queued")} /> : null}

        <View style={card} accessibilityLabel={t("events.detail.infoCard")}>
          {infoRow("calendar", when, { first: true })}
          {ev.place_name
            ? infoRow("pin", ev.place_name, {
                subtitle: placeSub,
                trailing: ev.place_url
                  ? link(t("events.detail.map"), () => void Linking.openURL(ev.place_url!))
                  : null,
              })
            : placeSub
              ? infoRow("pin", placeSub)
              : null}
          {deadline
            ? infoRow(
                "clock",
                t(closed ? "events.detail.deadlineClosed" : "events.detail.deadline", {
                  datetime: deadline.label,
                }),
                { tone: closed ? undefined : "warning" },
              )
            : null}
        </View>

        {/* 진행자: 리프레시 3행 밖 — 기존 문구·링크 유지 */}
        <View
          style={{ ...card, paddingHorizontal: theme.space[4], paddingVertical: theme.space[1] }}
        >
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: theme.space[3],
              minHeight: theme.size.touchMin + theme.space[1],
            }}
          >
            <LineIcon name="person" color={theme.colors.inkMuted} />
            <Text style={{ ...theme.text.body, color: theme.colors.ink, flex: 1 }}>
              {facilitator
                ? detail.facilitators.length > 1
                  ? t("events.detail.facilitatorMany", {
                      name: facilitator.name,
                      count: detail.facilitators.length - 1,
                    })
                  : t("events.detail.facilitator", { name: facilitator.name })
                : t("events.detail.noFacilitator")}
            </Text>
          </View>
        </View>

        {/* 참석 여부 카드 — 하단 바를 숨겨도 [응답 수정]으로 다시 고를 수 있음 */}
        <View
          style={{ ...card, padding: theme.space[4], gap: theme.space[2] }}
          accessibilityLabel={t("events.detail.rsvpCard.label")}
        >
          <Text style={{ ...theme.text.label, color: theme.colors.ink }}>
            {t("events.detail.rsvpCard.title")}
          </Text>
          <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
            {mine === "going"
              ? t("events.detail.rsvpCard.going")
              : mine === "not_going"
                ? t("events.detail.rsvpCard.notGoing")
                : mine === "maybe"
                  ? t("events.detail.rsvpCard.maybe")
                  : mine === "waitlist"
                    ? t("events.detail.rsvpCard.waitlist", {
                        pos: detail.my_rsvp?.waitlist_pos ?? 0,
                      })
                    : t("events.detail.rsvpCard.none")}
          </Text>
          {!closed && !cancelled ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("events.detail.rsvpCard.edit")}
              onPress={() => setRsvpExpandToken((n) => n + 1)}
              style={{
                alignSelf: "flex-start",
                minHeight: theme.size.touchMin,
                justifyContent: "center",
              }}
            >
              <Text style={{ ...theme.text.label, color: theme.colors.brandText }}>
                {t("events.detail.rsvpCard.edit")}
              </Text>
            </Pressable>
          ) : null}
          {clubSettlement?.settlement_preset ? (
            <View style={{ gap: theme.space[1] }}>
              <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
                {t("club.settings.settlement.event.summary", {
                  preset: t(
                    `club.settings.settlement.preset.${clubSettlement.settlement_preset}.title`,
                  ),
                })}
              </Text>
              {isAdmin && !cancelled ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t("club.settings.settlement.event.override")}
                  onPress={() => go("/items")}
                  style={{ minHeight: theme.size.touchMin, justifyContent: "center" }}
                >
                  <Text style={{ ...theme.text.label, color: theme.colors.brandText }}>
                    {t("club.settings.settlement.event.override")}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}
          {(() => {
            const notice = lateCancelMemberNotice({
              cancelDeadlineDays: lateSettings?.cancel_deadline_days,
              policy: lateSettings?.late_cancel_policy,
              percent: lateSettings?.late_cancel_percent,
            });
            if (!notice) return null;
            const message =
              notice.kind === "full_charge"
                ? t("club.settings.settlement.event.memberNoticeFull", { days: notice.days })
                : notice.kind === "percent_charge"
                  ? t("club.settings.settlement.event.memberNoticePercent", {
                      days: notice.days,
                      percent: notice.percent,
                    })
                  : t("club.settings.settlement.event.memberNoticeSubstitute", {
                      days: notice.days,
                    });
            return (
              <Text
                style={{ ...theme.text.caption, color: theme.colors.inkMuted }}
                accessibilityLabel={message}
              >
                {message}
              </Text>
            );
          })()}
          {myPrepaid ? (
            <Pressable
              accessibilityRole="link"
              accessibilityLabel={t("settlement.prepaid.summary.open")}
              onPress={() => go("/prepaid")}
              style={{
                minHeight: theme.size.touchMin,
                justifyContent: "center",
              }}
            >
              <Text
                style={{ ...theme.text.caption, color: theme.colors.brandText, ...tabularNums }}
              >
                {t("settlement.prepaid.summary.line", {
                  amount: formatAmountComma(myPrepaid.amount),
                  status: t(prepaidStatusLabelKey(myPrepaid.status)),
                })}
              </Text>
            </Pressable>
          ) : null}
          {detail.my_settlement_summary ? (
            <Pressable
              accessibilityRole="link"
              accessibilityLabel={t("settlement.summary.open")}
              onPress={() => go(`/settlement/${detail.my_settlement_summary!.item_id}`)}
              style={{
                minHeight: theme.size.touchMin,
                justifyContent: "center",
              }}
            >
              <Text
                style={{ ...theme.text.caption, color: theme.colors.brandText, ...tabularNums }}
              >
                {t("settlement.summary.line", {
                  amount: formatAmountComma(detail.my_settlement_summary.amount),
                  status: t(transferStatusLabelKey(detail.my_settlement_summary.transfer_status)),
                })}
              </Text>
            </Pressable>
          ) : null}
          {detail.my_item_summary ? (
            <Pressable
              accessibilityRole="link"
              accessibilityLabel={t("events.detail.itemSummary", {
                summary: detail.my_item_summary,
              })}
              onPress={() => go("/items")}
              style={{
                minHeight: theme.size.touchMin,
                justifyContent: "center",
              }}
            >
              <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
                {t("events.detail.itemSummary", { summary: detail.my_item_summary })}
              </Text>
            </Pressable>
          ) : (detail.items?.length ?? 0) > 0 && !cancelled ? (
            <Pressable
              accessibilityRole="link"
              accessibilityLabel={t("events.detail.items")}
              onPress={() => go("/items")}
              style={{
                minHeight: theme.size.touchMin,
                justifyContent: "center",
              }}
            >
              <Text style={{ ...theme.text.caption, color: theme.colors.brandText }}>
                {t("events.detail.items")}
              </Text>
            </Pressable>
          ) : null}
        </View>

        <View style={{ ...card, padding: theme.space[4], gap: theme.space[2] }}>
          <View
            style={{
              flexDirection: "row",
              alignItems: "baseline",
              justifyContent: "space-between",
              gap: theme.space[2],
            }}
          >
            <Text
              accessibilityRole="text"
              accessibilityLabel={
                ev.capacity != null
                  ? t("events.detail.goingWithCapacity", {
                      count: detail.going_count,
                      capacity: ev.capacity,
                    })
                  : t("events.detail.goingCount", { count: detail.going_count })
              }
              style={{ ...theme.text.label, color: theme.colors.ink, flexShrink: 1 }}
            >
              {t("events.detail.goingPrefix") ? `${t("events.detail.goingPrefix")} ` : null}
              <Text
                style={{
                  fontFamily: fontFamily.bold,
                  fontSize: Math.round(22 * theme.textScale),
                  ...tabularNums,
                }}
              >
                {String(detail.going_count)}
              </Text>
              {ev.capacity != null
                ? t("events.detail.goingCapacitySuffix", { capacity: ev.capacity })
                : t("events.detail.goingSuffix")}
            </Text>
            <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
              {t("events.detail.otherCounts", {
                maybe: detail.maybe_count,
                notGoing: detail.not_going_count,
              })}
            </Text>
          </View>
          {ev.capacity != null ? (
            <ProgressBar
              value={detail.going_count / Math.max(1, ev.capacity)}
              accessibilityLabel={t("events.detail.progressLabel", {
                count: detail.going_count,
                capacity: ev.capacity,
              })}
            />
          ) : null}
          {detail.waitlist_count > 0 ? (
            <Text style={{ ...theme.text.caption, color: theme.colors.warning }}>
              {t("events.detail.waitlistCount", { count: detail.waitlist_count })}
            </Text>
          ) : null}
          {canManageRsvp ? (
            <>
              <EventRsvpRoster
                members={rsvpRoster}
                busy={busy}
                disabled={cancelled}
                onChange={(memberId, status) => void setMemberAnswer(memberId, status)}
              />
              {!cancelled ? (
                <EventMealCheckPanel
                  items={mealItems}
                  rosters={mealRosters}
                  members={rsvpRoster}
                  busy={busy}
                  onToggleGoing={(item, row, attending) =>
                    void toggleMealGoing(item as EventItem, row, attending)
                  }
                  onCheckUnanswered={(item, member) =>
                    void checkUnansweredMeal(item as EventItem, member)
                  }
                />
              ) : null}
            </>
          ) : detail.going.length === 0 ? (
            <Text
              style={{
                ...theme.text.body,
                color: theme.colors.inkMuted,
                marginTop: theme.space[2],
              }}
            >
              {t("events.detail.noAttendees")}
            </Text>
          ) : (
            <View
              accessibilityLabel={t("events.detail.attendees")}
              style={{
                flexDirection: "row",
                flexWrap: "wrap",
                marginTop: theme.space[2],
                rowGap: theme.space[2] + 2,
              }}
            >
              {shown.map((p) => {
                const notJoined = notJoinedIds.has(p.user_id);
                const faceLabel = notJoined ? `${p.name}, ${t("roster.badgeNotJoined")}` : p.name;
                return (
                  <View
                    key={p.user_id}
                    accessibilityLabel={faceLabel}
                    style={{ width: `${100 / 6}%`, alignItems: "center", gap: theme.space[1] }}
                  >
                    <View
                      accessibilityElementsHidden
                      importantForAccessibility="no-hide-descendants"
                      style={{
                        width: 38,
                        height: 38,
                        borderRadius: theme.radius.pill,
                        backgroundColor: theme.colors.surfaceAlt,
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Text
                        style={{
                          ...theme.text.caption,
                          fontFamily: fontFamily.bold,
                          color: theme.colors.ink,
                        }}
                      >
                        {initialOf(p.name)}
                      </Text>
                    </View>
                    <Text
                      numberOfLines={1}
                      style={{ ...theme.text.tabLabel, color: theme.colors.inkMuted }}
                    >
                      {p.name}
                    </Text>
                    {notJoined ? (
                      <Badge label={t("roster.badgeNotJoined")} variant="warning-soft" />
                    ) : null}
                  </View>
                );
              })}
            </View>
          )}
          {!canManageRsvp && (more > 0 || expanded) ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                expanded
                  ? t("events.detail.showLess")
                  : t("events.detail.showMore", { count: more })
              }
              onPress={() => setExpanded((v) => !v)}
              style={{
                minHeight: theme.size.touchMin,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text style={{ ...theme.text.label, color: theme.colors.brandText }}>
                {expanded
                  ? t("events.detail.showLess")
                  : t("events.detail.showMore", { count: more })}
              </Text>
            </Pressable>
          ) : null}
        </View>

        {tools.length > 0 ? (
          <View
            style={{ ...card, overflow: "hidden" }}
            accessibilityLabel={
              ev.kind === "tournament"
                ? t("events.detail.tools")
                : t("events.detail.tournamentMenu")
            }
          >
            <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
              {tools.map((cell, i) => {
                const col = i % 2;
                const row = Math.floor(i / 2);
                const rows = Math.ceil(tools.length / 2);
                return (
                  <Pressable
                    key={cell.label}
                    accessibilityRole="button"
                    accessibilityLabel={cell.label}
                    onPress={cell.onPress}
                    style={{
                      width: "50%",
                      minHeight: theme.size.touchMin + theme.space[2],
                      paddingVertical: theme.space[3] + 2,
                      paddingHorizontal: theme.space[4],
                      justifyContent: "center",
                      borderRightWidth: col === 0 ? 1 : 0,
                      borderBottomWidth: row < rows - 1 ? 1 : 0,
                      borderColor: theme.colors.lineSoft,
                    }}
                  >
                    <Text
                      style={{
                        ...theme.text.caption,
                        fontFamily: fontFamily.semibold,
                        color: theme.colors.ink,
                      }}
                    >
                      {cell.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}

        {actionRows.length > 0 ? (
          <View style={{ ...card, overflow: "hidden" }}>
            {actionRows.map((r) => (
              <ListRow key={r.label} title={r.label} onPress={r.onPress} />
            ))}
          </View>
        ) : null}
      </ScrollView>
      <RsvpResponseBar
        mine={mine}
        status={statusBar}
        busy={busy}
        disabled={closed || cancelled}
        onRespond={(s) => void respond(s)}
        forceExpandToken={rsvpExpandToken}
      />
      <ScopeSheet
        visible={cancelAsk}
        mode="cancel"
        isSeries={Boolean(ev.series_id)}
        pivotDate={pivotDate}
        scopes={["this", "cancelFollowing"]}
        countsFor={(scope) =>
          ev.series_id
            ? scopeCounts(
                scopeEvents,
                ev.id,
                scope === "cancelFollowing" ? "cancelFollowing" : "this",
              )
            : { count: 1, kept: 0, notify: responders }
        }
        busy={busy}
        onClose={() => setCancelAsk(false)}
        onConfirm={(scope, reason) => void confirmCancel(scope, reason)}
      />
      <LateCancelConfirmSheet
        visible={lateSheetOpen}
        gate={lateGate}
        busy={busy}
        onClose={() => {
          setLateSheetOpen(false);
          setLateGate(null);
        }}
        onConfirmCancel={() => {
          setLateSheetOpen(false);
          setLateGate(null);
          void doRespond("not_going");
        }}
        onRequestSubstitute={() => {
          setLateSheetOpen(false);
          setLateGate(null);
          void doRespond("not_going", { requestSubstitute: true });
        }}
      />
    </View>
  );
}
