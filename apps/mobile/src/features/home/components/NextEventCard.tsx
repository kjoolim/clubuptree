import { router, type Href } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";

import { deviceTimeZone } from "../../../lib/datetime";
import { useOnline } from "../../../lib/platform";
import { Button } from "../../../ui/Button";
import { LineIcon } from "../../../ui/LineIcon";
import { SectionLabel } from "../../../ui/SectionLabel";
import { Skeleton } from "../../../ui/Skeleton";
import { useTheme } from "../../../ui/theme";
import { fontFamily, tabularNums } from "../../../ui/tokens";
import { hasRsvpAnswer, RsvpAnswerChip } from "../../events/components/RsvpAnswerChip";
import { initialOf, optimisticRsvp, responseStatus } from "../../events/eventDetailView";
import type { RsvpStatus } from "../../events/rsvpApi";
import { submitRsvpViaOutbox } from "../../events/submitRsvp";
import { formatAmountComma } from "../../settlement/amountFormat";
import {
  getClubLateCancelSettings,
  getEventPrepaidDetail,
  requestLateCancelSubstitute,
  type ClubLateCancelSettings,
  type MyPrepaidPayment,
} from "../../settlement/api";
import { ItemRsvpSheet } from "../../settlement/components/ItemRsvpSheet";
import { LateCancelConfirmSheet } from "../../settlement/components/LateCancelConfirmSheet";
import {
  evaluateLateCancelGate,
  type LateCancelGateResult,
} from "../../settlement/lateCancelGate";
import { prepaidStatusLabelKey } from "../../settlement/prepaidMemberLabel";
import { transferStatusLabelKey } from "../../settlement/mySettlementSummary";
import { useAppOutbox } from "../../sync/appOutbox";
import { getNextEvent, type NextEvent } from "../api";
import { nextEventLabel, nextEventWhen } from "../nextEvent";

type Answer = Exclude<RsvpStatus, "waitlist">;
const ANSWERS = ["going", "not_going", "maybe"] as const;

/**
 * SCR-101 next_event 블록 — 리프레시 Main brand 면 카드 (T-211, FR-A05, FLOW-02)
 * 홈에서 바로 참석 응답. 이미 응답이면 #183과 같은 「내 응답 · 수정」칩 (CLU-172).
 * 일정이 없으면 운영진 [일정 만들기] / 회원 문장 (02 §5)
 */
export function NextEventCard({ clubId, isAdmin }: { clubId: string; isAdmin: boolean }) {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const { isOnline } = useOnline();
  const { enqueue, outbox, flush } = useAppOutbox();
  const locale = i18n?.language ?? "ko";
  const [event, setEvent] = useState<NextEvent | null | undefined>(undefined);
  const [error, setError] = useState(false);
  const [queued, setQueued] = useState(false);
  const [busy, setBusy] = useState(false);
  /** 칩에서 [수정]·방금 응답 후 버튼 유지. 클럽/로드 바뀌면 리셋 → 이미 응답이면 다시 칩 */
  const [editingRsvp, setEditingRsvp] = useState(false);
  /** CLU-186: 구성·식사 요약 탭 → 항목 수정 시트 */
  const [itemSheetOpen, setItemSheetOpen] = useState(false);
  const [myPrepaid, setMyPrepaid] = useState<MyPrepaidPayment | null>(null);
  const [lateSettings, setLateSettings] = useState<ClubLateCancelSettings | null>(null);
  const [lateGate, setLateGate] = useState<Extract<LateCancelGateResult, { needed: true }> | null>(
    null,
  );
  const [lateSheetOpen, setLateSheetOpen] = useState(false);

  const load = useCallback(async () => {
    const next = await getNextEvent(clubId, Date.now());
    setEvent(next);
    if (!next) {
      setMyPrepaid(null);
      setLateSettings(null);
      return;
    }
    const [prepaid, settings] = await Promise.all([
      getEventPrepaidDetail(next.event.id).catch(() => null),
      getClubLateCancelSettings(clubId).catch(() => null),
    ]);
    setMyPrepaid(prepaid?.my_payment ?? null);
    setLateSettings(settings);
  }, [clubId]);

  useEffect(() => {
    setEvent(undefined);
    setError(false);
    setQueued(false);
    setEditingRsvp(false);
    void load().catch(() => setEvent(null));
  }, [load]);

  // 연결되면 쌓인 응답을 보내고 화면을 맞춘다 (T-021c)
  // flush 후에는 이미 응답한 상태이므로 칩으로 접는다 (CLU-172 · #193).
  // setQueued(false)를 load보다 먼저 하면 queued deps cleanup이 cancelled=true가 되어
  // setEditingRsvp(false)가 건너뛰어 버튼이 펼친 채로 남는다 (rsvp-outbox).
  useEffect(() => {
    if (!queued || !isOnline) return;
    let cancelled = false;
    void (async () => {
      await flush();
      if (cancelled) return;
      try {
        await load();
        if (cancelled) return;
        setEditingRsvp(false);
        setQueued(false);
      } catch {
        if (!cancelled) {
          setQueued(false);
          setError(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [queued, isOnline, flush, load]);

  async function doRespond(status: Answer, opts?: { requestSubstitute?: boolean }) {
    if (!event) return;
    const prev = event;
    setBusy(true);
    setError(false);
    setQueued(false);
    setEditingRsvp(true);
    setEvent(optimisticRsvp(event, status));
    // T-021c: 홈에서도 아웃박스를 거친다 (FR-A05, SCR-101)
    const sent = await submitRsvpViaOutbox({
      eventId: event.event.id,
      status,
      isOnline,
      enqueue,
      remove: (itemId) => outbox.remove(itemId),
    });
    if (sent.outcome === "sent") {
      if (opts?.requestSubstitute && status === "not_going") {
        await requestLateCancelSubstitute(event.event.id).catch(() => undefined);
      }
      try {
        await load();
      } catch {
        setError(true);
      }
    } else if (sent.outcome === "queued") {
      setQueued(true);
    } else {
      setEvent(prev);
      setError(true);
    }
    setBusy(false);
  }

  async function respond(status: Answer) {
    if (!event) return;
    const wasGoing = event.my_rsvp?.status === "going" || event.my_rsvp?.status === "waitlist";
    if (status === "not_going" && wasGoing && lateSettings) {
      const gate = evaluateLateCancelGate({
        startsAt: event.event.starts_at,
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

  const emptyCard = {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.card,
    borderWidth: 1,
    borderColor: theme.colors.line,
    padding: theme.space[4],
  } as const;

  if (event === undefined) {
    return (
      <View style={{ ...emptyCard, gap: theme.space[2] }}>
        <Skeleton height={theme.space[6]} />
        <Skeleton height={theme.space[8]} />
        <Skeleton height={theme.size.touchMin} />
      </View>
    );
  }

  if (event === null) {
    return (
      <View style={{ ...emptyCard, gap: theme.space[3] }}>
        <SectionLabel>{t("home.nextEvent.section")}</SectionLabel>
        <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
          {t("home.nextEvent.empty")}
        </Text>
        {isAdmin ? (
          <Button
            label={t("home.nextEvent.create")}
            onPress={() => router.push("/event/new" as Href)}
          />
        ) : null}
      </View>
    );
  }

  const ev = event.event;
  const now = Date.now();
  const label = nextEventLabel(ev.rsvp_deadline, now);
  const closed = ev.rsvp_deadline ? new Date(ev.rsvp_deadline).getTime() < now : false;
  const mine = event.my_rsvp?.status;
  const cancelled = Boolean(ev.cancelled_at);
  const status = cancelled
    ? { key: "events.detail.status.cancelled", tone: "muted" as const, params: undefined }
    : responseStatus(mine, event.my_rsvp?.waitlist_pos, closed);
  const highlighted: RsvpStatus = mine === "waitlist" ? "going" : (mine ?? "going");
  const pillKey =
    label.key === "home.nextEvent.label"
      ? null
      : label.key === "home.nextEvent.labelClosed"
        ? "home.nextEvent.deadlineClosed"
        : label.key === "home.nextEvent.labelDays"
          ? "home.nextEvent.deadlineDays"
          : "home.nextEvent.deadlineHours";
  const a11yLabel = t(label.key, label.params ?? {});
  const faces = event.going.slice(0, 3);
  // 이미 응답(대기·마감·취소 제외)이고 수정 중이 아니면 칩 (CLU-172)
  const showRsvpChip =
    hasRsvpAnswer(mine) && mine !== "waitlist" && !closed && !cancelled && !editingRsvp;

  return (
    <View
      accessibilityLabel={a11yLabel}
      style={{
        backgroundColor: theme.colors.brand,
        borderRadius: theme.radius.lg,
        padding: theme.space[4] + theme.space[1],
        ...theme.shadow.float,
      }}
    >
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
        <SectionLabel tone="onBrand">{t("home.nextEvent.section")}</SectionLabel>
        {pillKey ? (
          <View
            style={{
              backgroundColor: theme.colors.brandSoft,
              paddingHorizontal: theme.space[2] + 2,
              paddingVertical: theme.space[1],
              borderRadius: theme.radius.pill,
            }}
          >
            <Text
              style={{
                ...theme.text.tabLabel,
                fontFamily: fontFamily.semibold,
                color: theme.colors.brandText,
              }}
            >
              {t(pillKey, label.params ?? {})}
            </Text>
          </View>
        ) : null}
      </View>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={t("home.nextEvent.open", { title: ev.title })}
        onPress={() => router.push(`/event/${ev.id}` as Href)}
        style={{ marginTop: theme.space[3] }}
      >
        <Text
          accessibilityRole="header"
          numberOfLines={theme.textScale > 1 ? 3 : 2}
          style={{
            ...theme.text.title,
            fontSize: Math.round(24 * theme.textScale),
            lineHeight: Math.round(32 * theme.textScale),
            color: cancelled ? theme.colors.brandSoft : theme.colors.bg,
            textDecorationLine: cancelled ? "line-through" : "none",
          }}
        >
          {ev.title}
        </Text>
        <Text style={{ ...theme.text.caption, color: theme.colors.brandSoft, marginTop: 4 }}>
          {nextEventWhen(ev.starts_at, ev.place_name, deviceTimeZone(), locale)}
        </Text>
      </Pressable>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: theme.space[2] + 2,
          marginTop: theme.space[4],
        }}
      >
        {faces.length > 0 ? (
          <View
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={{ flexDirection: "row" }}
          >
            {faces.map((p, i) => (
              <View
                key={p.user_id}
                style={{
                  width: 26,
                  height: 26,
                  borderRadius: theme.radius.pill,
                  backgroundColor: theme.colors.surfaceAlt,
                  alignItems: "center",
                  justifyContent: "center",
                  borderWidth: 2,
                  borderColor: theme.colors.brand,
                  marginLeft: i === 0 ? 0 : -8,
                }}
              >
                <Text
                  style={{
                    fontFamily: fontFamily.bold,
                    fontSize: Math.round(11 * theme.textScale),
                    color: theme.colors.ink,
                  }}
                >
                  {initialOf(p.name)}
                </Text>
              </View>
            ))}
          </View>
        ) : null}
        {/* 정원 있으면 progressbar로 참석 수 고지 (e2e·이벤트 상세와 같은 이름) */}
        <View
          accessible
          accessibilityRole={ev.capacity != null ? "progressbar" : "text"}
          accessibilityLabel={
            ev.capacity != null
              ? t("events.detail.progressLabel", {
                  count: event.going_count,
                  capacity: ev.capacity,
                })
              : t("home.nextEvent.count", { count: event.going_count })
          }
          accessibilityValue={
            ev.capacity != null
              ? {
                  min: 0,
                  max: ev.capacity,
                  now: event.going_count,
                }
              : undefined
          }
          style={{ flexDirection: "row", alignItems: "baseline", flexShrink: 1 }}
        >
          <Text style={{ ...theme.text.caption, color: theme.colors.brandSoft }}>
            <Text
              style={{
                fontFamily: fontFamily.bold,
                color: theme.colors.bg,
                ...tabularNums,
              }}
            >
              {event.going_count}
            </Text>
            {ev.capacity != null
              ? t("home.nextEvent.countWithCapacity", { capacity: ev.capacity })
              : t("home.nextEvent.countOnly")}
          </Text>
        </View>
      </View>
      {error ? (
        <Text
          accessibilityLiveRegion="polite"
          style={{ ...theme.text.caption, color: theme.colors.warningSoft, marginTop: theme.space[2] }}
        >
          {t("home.nextEvent.rsvpFailed")}
        </Text>
      ) : null}
      {queued ? (
        <Text
          accessibilityLiveRegion="polite"
          style={{ ...theme.text.caption, color: theme.colors.warningSoft, marginTop: theme.space[2] }}
        >
          {t("home.nextEvent.queued")}
        </Text>
      ) : null}
      {!error && status ? (
        <View
          accessibilityLiveRegion="polite"
          accessibilityLabel={t(status.key, status.params ?? {})}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: theme.space[1],
            marginTop: theme.space[2],
          }}
        >
          {status.tone === "success" ? (
            <LineIcon name="check" color={theme.colors.brandSoft} />
          ) : null}
          <Text
            style={{
              ...(status.tone === "muted" ? theme.text.caption : theme.text.label),
              color: theme.colors.brandSoft,
              flexShrink: 1,
            }}
          >
            {status.params?.xp != null
              ? t(`${status.key}Base`, status.params)
              : t(status.key, status.params ?? {})}
            {status.params?.xp != null ? (
              <Text style={{ color: theme.colors.accent, ...tabularNums }}>
                {` · ${t("events.detail.status.xp", { xp: status.params.xp })}`}
              </Text>
            ) : null}
          </Text>
        </View>
      ) : null}
      {myPrepaid && !cancelled ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("settlement.prepaid.summary.open")}
          onPress={() => router.push(`/event/${event.event.id}/prepaid` as Href)}
          style={{ marginTop: theme.space[2], minHeight: theme.size.touchMin, justifyContent: "center" }}
        >
          <Text style={{ ...theme.text.caption, color: theme.colors.brandSoft, ...tabularNums }}>
            {t("settlement.prepaid.summary.line", {
              amount: formatAmountComma(myPrepaid.amount),
              status: t(prepaidStatusLabelKey(myPrepaid.status)),
            })}
          </Text>
        </Pressable>
      ) : null}
      {event.my_settlement_summary && !cancelled ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("settlement.summary.open")}
          onPress={() =>
            router.push(
              `/event/${event.event.id}/settlement/${event.my_settlement_summary!.item_id}` as Href,
            )
          }
          style={{ marginTop: theme.space[2], minHeight: theme.size.touchMin, justifyContent: "center" }}
        >
          <Text style={{ ...theme.text.caption, color: theme.colors.brandSoft, ...tabularNums }}>
            {t("settlement.summary.line", {
              amount: formatAmountComma(event.my_settlement_summary.amount),
              status: t(transferStatusLabelKey(event.my_settlement_summary.transfer_status)),
            })}
          </Text>
        </Pressable>
      ) : null}
      {event.my_item_summary && !cancelled ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("events.detail.itemSummaryEdit")}
          onPress={() => setItemSheetOpen(true)}
          style={{ marginTop: theme.space[2], minHeight: theme.size.touchMin, justifyContent: "center" }}
        >
          <Text style={{ ...theme.text.caption, color: theme.colors.brandSoft }}>
            {t("events.detail.itemSummary", { summary: event.my_item_summary })}
          </Text>
        </Pressable>
      ) : null}
      {/* 이미 응답: 칩 / 미응답·수정·대기·마감·취소: 버튼 (CLU-172, #183 칩 재사용) */}
      {showRsvpChip ? (
        <View style={{ marginTop: theme.space[4] }}>
          <RsvpAnswerChip
            status={mine}
            tone="onBrand"
            showCheck={status?.tone === "success"}
            itemSummary={event.my_item_summary}
            onPress={() => setEditingRsvp(true)}
          />
        </View>
      ) : (
        <View style={{ flexDirection: "row", gap: theme.space[2], marginTop: theme.space[4] }}>
          {ANSWERS.map((s) => {
            const selected = mine === s || (s === "going" && mine === "waitlist");
            return (
              <View key={s} style={{ flex: 1 }}>
                <Button
                  label={t(`events.detail.${s === "not_going" ? "notGoing" : s}`)}
                  variant={highlighted === s ? "inverse" : "onBrand"}
                  selected={selected}
                  disabled={busy || closed || cancelled}
                  onPress={() => void respond(s)}
                />
              </View>
            );
          })}
        </View>
      )}
      {/* FLOW-03 홈 [출석하기] → SCR-405 (T-022a) */}
      {!cancelled ? (
        <View style={{ marginTop: theme.space[2] }}>
          <Button
            label={t("home.nextEvent.scanQr")}
            variant="onBrand"
            onPress={() => router.push("/scan" as Href)}
            accessibilityLabel={t("home.nextEvent.scanQr")}
          />
        </View>
      ) : null}
      {itemSheetOpen ? (
        <ItemRsvpSheet
          visible
          eventId={ev.id}
          onClose={() => setItemSheetOpen(false)}
          onSaved={() => {
            void load();
          }}
        />
      ) : null}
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
