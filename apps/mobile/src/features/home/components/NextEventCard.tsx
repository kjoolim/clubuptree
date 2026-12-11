import { router, type Href } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";

import { deviceTimeZone } from "../../../lib/datetime";
import { useOnline } from "../../../lib/platform";
import { Button } from "../../../ui/Button";
import { LineIcon } from "../../../ui/LineIcon";
import { Skeleton } from "../../../ui/Skeleton";
import { useTheme } from "../../../ui/theme";
import { optimisticRsvp, responseStatus } from "../../events/eventDetailView";
import type { RsvpStatus } from "../../events/rsvpApi";
import { submitRsvpViaOutbox } from "../../events/submitRsvp";
import { useAppOutbox } from "../../sync/appOutbox";
import { getNextEvent, type NextEvent } from "../api";
import { nextEventLabel, nextEventWhen } from "../nextEvent";

type Answer = Exclude<RsvpStatus, "waitlist">;
const ANSWERS = ["going", "not_going", "maybe"] as const;

/**
 * SCR-101 next_event 블록 — 목업 Main 상단 카드 (T-021b, FR-A05, FLOW-02, IMPLEMENTATION_GUIDE §5.1)
 * 홈에서 바로 참석 응답. 일정이 없으면 운영진 [일정 만들기] / 회원 문장 (02 §5)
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

  const load = useCallback(async () => {
    setEvent(await getNextEvent(clubId, Date.now()));
  }, [clubId]);

  useEffect(() => {
    setEvent(undefined);
    setError(false);
    setQueued(false);
    void load().catch(() => setEvent(null));
  }, [load]);

  // 연결되면 쌓인 응답을 보내고 화면을 맞춘다 (T-021c)
  useEffect(() => {
    if (!queued || !isOnline) return;
    let cancelled = false;
    void (async () => {
      await flush();
      if (cancelled) return;
      setQueued(false);
      try {
        await load();
      } catch {
        if (!cancelled) setError(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [queued, isOnline, flush, load]);

  async function respond(status: Answer) {
    if (!event) return;
    const prev = event;
    setBusy(true);
    setError(false);
    setQueued(false);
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

  const cardStyle = {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.md,
    padding: theme.space[4],
    ...theme.shadow.card,
  } as const;

  if (event === undefined) {
    return (
      <View style={{ ...cardStyle, gap: theme.space[2] }}>
        <Skeleton height={theme.space[6]} />
        <Skeleton height={theme.space[8]} />
        <Skeleton height={theme.size.touchMin} />
      </View>
    );
  }

  if (event === null) {
    return (
      <View style={{ ...cardStyle, gap: theme.space[3] }}>
        <Text
          style={{
            ...theme.text.caption,
            fontFamily: theme.text.label.fontFamily,
            color: theme.colors.brandText,
          }}
        >
          {t("home.nextEvent.label")}
        </Text>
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

  return (
    <View accessibilityLabel={t("home.nextEvent.label")} style={cardStyle}>
      <Text
        style={{
          ...theme.text.caption,
          fontFamily: theme.text.label.fontFamily,
          color: theme.colors.brandText,
        }}
      >
        {t(label.key, label.params ?? {})}
      </Text>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={t("home.nextEvent.open", { title: ev.title })}
        onPress={() => router.push(`/event/${ev.id}` as Href)}
        style={{ marginTop: theme.space[1] }}
      >
        <Text
          accessibilityRole="header"
          style={{
            ...theme.text.title,
            color: cancelled ? theme.colors.inkMuted : theme.colors.ink,
            textDecorationLine: cancelled ? "line-through" : "none",
          }}
        >
          {ev.title}
        </Text>
        <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
          {nextEventWhen(ev.starts_at, ev.place_name, deviceTimeZone(), locale)}
        </Text>
      </Pressable>
      <Text
        style={{ ...theme.text.bodyStrong, color: theme.colors.ink, marginTop: theme.space[2] }}
      >
        {t("home.nextEvent.count", { count: event.going_count })}
        {ev.capacity != null ? (
          <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
            {t("home.nextEvent.capacity", { count: ev.capacity })}
          </Text>
        ) : null}
      </Text>
      {error ? (
        <Text
          accessibilityLiveRegion="polite"
          style={{ ...theme.text.caption, color: theme.colors.danger, marginTop: theme.space[1] }}
        >
          {t("home.nextEvent.rsvpFailed")}
        </Text>
      ) : null}
      {queued ? (
        <Text
          accessibilityLiveRegion="polite"
          style={{ ...theme.text.caption, color: theme.colors.warning, marginTop: theme.space[1] }}
        >
          {t("home.nextEvent.queued")}
        </Text>
      ) : null}
      {!error && status ? (
        <View
          accessibilityLiveRegion="polite"
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: theme.space[1],
            marginTop: theme.space[1],
          }}
        >
          {status.tone === "success" ? (
            <LineIcon name="check" color={theme.colors.success} />
          ) : null}
          <Text
            style={{
              ...(status.tone === "muted" ? theme.text.caption : theme.text.label),
              color:
                status.tone === "success"
                  ? theme.colors.success
                  : status.tone === "warning"
                    ? theme.colors.warning
                    : theme.colors.inkMuted,
              flexShrink: 1,
            }}
          >
            {t(status.key, status.params ?? {})}
          </Text>
        </View>
      ) : null}
      <View style={{ flexDirection: "row", gap: theme.space[2], marginTop: theme.space[3] }}>
        {ANSWERS.map((s) => (
          <View key={s} style={{ flex: 1 }}>
            <Button
              label={t(`events.detail.${s === "not_going" ? "notGoing" : s}`)}
              variant={highlighted === s ? "primary" : "secondary"}
              selected={mine === s || (s === "going" && mine === "waitlist")}
              disabled={busy || closed || cancelled}
              onPress={() => void respond(s)}
            />
          </View>
        ))}
      </View>
      {/* FLOW-03 홈 [출석하기] → SCR-405 (T-022a) */}
      {!cancelled ? (
        <View style={{ marginTop: theme.space[2] }}>
          <Button
            label={t("home.nextEvent.scanQr")}
            variant="soft"
            onPress={() => router.push("/scan" as Href)}
            accessibilityLabel={t("home.nextEvent.scanQr")}
          />
        </View>
      ) : null}
    </View>
  );
}
