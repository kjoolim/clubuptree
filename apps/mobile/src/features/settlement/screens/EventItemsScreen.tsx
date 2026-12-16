import { router, useFocusEffect, useLocalSearchParams, type Href } from "expo-router";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";

import { deviceTimeZone, formatDateTimeLabel } from "../../../lib/datetime";
import { useAuth } from "../../../lib/auth/AuthContext";
import { useOnline } from "../../../lib/platform";
import { canRenderCardImage, type CardImage } from "../../../lib/platform/shareImage";
import { Badge } from "../../../ui/Badge";
import { Banner } from "../../../ui/Banner";
import { BottomSheet } from "../../../ui/BottomSheet";
import { Button } from "../../../ui/Button";
import { ScreenHeader } from "../../../ui/ScreenHeader";
import { Skeleton } from "../../../ui/Skeleton";
import { Toggle } from "../../../ui/Toggle";
import { useTheme } from "../../../ui/theme";
import { fontFamily, tabularNums } from "../../../ui/tokens";
import { useClubStore } from "../../club/clubStore";
import { mealCheckRows } from "../../events/eventRsvpRosterView";
import { listEventRsvpRoster, type EventRsvpRosterMember } from "../../events/rsvpApi";
import { drawListCard, listCardSize } from "../../share/listCard";
import { ShareActions } from "../../share/ShareActions";
import { useAppOutbox } from "../../sync/appOutbox";
import { Chip } from "../../../ui/Chip";
import {
  deleteEventItem,
  getEventPrepaid,
  listEventItemRsvps,
  listEventItems,
  setMemberItemRsvp,
  upsertEventItem,
  upsertEventPrepaid,
  type EventItem,
  type EventItemRsvpRow,
  type PrepaidBalancePolicy,
} from "../api";
import { formatAmountComma, parseAmountDigits } from "../amountFormat";
import {
  buildMealShareCardModel,
  buildMealShareText,
  filterMealShareItems,
  mealShareItems,
  type MealShareItem,
  type MealShareLabels,
} from "../mealShareCard";
import { submitItemRsvpViaOutbox } from "../submitItemRsvp";

type ShareSession = { mode: "item"; itemIds: string[] } | { mode: "event"; itemIds: string[] };

function isClosed(deadline: string | null | undefined, now: number): boolean {
  if (!deadline) return false;
  return Date.parse(deadline) < now;
}

/** CLU-186 PR2: 구성·식사 — 옵트아웃 체크·게스트·마감·명부 대리·CRUD */
export function EventItemsScreen() {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const { isOnline } = useOnline();
  const { enqueue, outbox } = useAppOutbox();
  const clubs = useClubStore((s) => s.clubs);
  const activeClubId = useClubStore((s) => s.activeClubId);
  const club = clubs.find((c) => c.id === activeClubId);
  const isAdmin = club?.role === "owner" || club?.role === "admin";
  const tz = deviceTimeZone();
  const locale = i18n.language ?? "ko";

  const [items, setItems] = useState<EventItem[] | null>(null);
  const [rosters, setRosters] = useState<Record<string, EventItemRsvpRow[]>>({});
  const [rsvpRoster, setRsvpRoster] = useState<EventRsvpRosterMember[]>([]);
  const [myGuests, setMyGuests] = useState<Record<string, number>>({});
  const [myGuestNames, setMyGuestNames] = useState<Record<string, string>>({});
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editPlace, setEditPlace] = useState("");
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [queued, setQueued] = useState(false);
  const [prepaidAmount, setPrepaidAmount] = useState(0);
  const [prepaidPolicy, setPrepaidPolicy] = useState<PrepaidBalancePolicy>("to_dues");
  const [shareSession, setShareSession] = useState<ShareSession | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    setError(false);
    try {
      const list = await listEventItems(id);
      setItems(list);
      if (isAdmin) {
        const prepaid = await getEventPrepaid(id).catch(() => null);
        setPrepaidAmount(prepaid?.amount_per_person ?? 0);
        setPrepaidPolicy(prepaid?.balance_policy ?? "to_dues");
        setRsvpRoster(await listEventRsvpRoster(id).catch(() => [] as EventRsvpRosterMember[]));
      } else {
        setRsvpRoster([]);
      }
      const guests: Record<string, number> = {};
      const names: Record<string, string> = {};
      if (list.length > 0) {
        const pairs = await Promise.all(
          list.map(async (item) => [item.id, await listEventItemRsvps(item.id)] as const),
        );
        const next: Record<string, EventItemRsvpRow[]> = {};
        for (const [itemId, rows] of pairs) {
          next[itemId] = rows;
          const mine = user?.id ? rows.find((r) => r.user_id === user.id) : undefined;
          if (mine) {
            guests[itemId] = mine.guest_count;
            names[itemId] = mine.guest_names.join(", ");
          }
        }
        if (isAdmin) setRosters(next);
        setMyGuests((prev) => ({ ...prev, ...guests }));
        setMyGuestNames((prev) => ({ ...prev, ...names }));
      }
    } catch {
      setError(true);
      setItems([]);
    }
  }, [id, isAdmin, user?.id]);

  async function savePrepaid() {
    if (!id || !isAdmin) return;
    setBusy(true);
    setNotice(null);
    try {
      await upsertEventPrepaid(id, {
        amount_per_person: prepaidAmount,
        balance_policy: prepaidPolicy,
      });
      setNotice(t("settlement.prepaid.saved"));
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  function lockedForMember(item: EventItem): boolean {
    return !isAdmin && isClosed(item.rsvp_deadline, Date.now());
  }

  async function saveMine(
    item: EventItem,
    attending: boolean,
    guestCount: number,
    guestNamesCsv: string,
  ) {
    if (lockedForMember(item)) return;
    const names = guestNamesCsv
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 20);
    setBusy(true);
    setNotice(null);
    setQueued(false);
    setItems(
      (prev) =>
        prev?.map((row) =>
          row.id === item.id
            ? {
                ...row,
                my_attending: attending,
                attending_count: Math.max(
                  0,
                  row.attending_count + (attending === row.my_attending ? 0 : attending ? 1 : -1),
                ),
              }
            : row,
        ) ?? null,
    );
    setMyGuests((prev) => ({ ...prev, [item.id]: attending ? guestCount : 0 }));
    try {
      const result = await submitItemRsvpViaOutbox({
        itemId: item.id,
        attending,
        guestCount: attending ? guestCount : 0,
        guestNames: attending ? names : [],
        isOnline,
        enqueue,
        remove: (itemId) => outbox.remove(itemId),
      });
      if (result.outcome === "queued") {
        setQueued(true);
        setNotice(t("settlement.items.queued"));
      } else if (result.outcome === "rejected") {
        setError(true);
        await load();
      } else {
        setNotice(t("settlement.items.saved"));
        await load();
      }
    } catch {
      setError(true);
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function saveMember(item: EventItem, member: EventItemRsvpRow, attending: boolean) {
    setBusy(true);
    setNotice(null);
    try {
      await setMemberItemRsvp(
        item.id,
        member.user_id,
        attending,
        attending ? member.guest_count : 0,
        attending ? member.guest_names : [],
      );
      setNotice(t("settlement.items.saved"));
      await load();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  /** 미응답 회원을 일정 참석으로 바꾸고 항목을 체크 (set_member_item_rsvp) */
  async function checkUnanswered(item: EventItem, member: EventRsvpRosterMember) {
    setBusy(true);
    setNotice(null);
    try {
      await setMemberItemRsvp(item.id, member.user_id, true, 0, []);
      setNotice(t("settlement.items.saved"));
      await load();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  async function addMeal(kind: "lunch" | "dinner") {
    if (!id) return;
    setBusy(true);
    setNotice(null);
    try {
      await upsertEventItem({
        event_id: id,
        kind,
        title: t(`settlement.kind.${kind}`),
        sort_order: kind === "lunch" ? 1 : 2,
      });
      setNotice(t("settlement.items.saved"));
      await load();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  async function saveEdit(item: EventItem) {
    const title = editTitle.trim();
    if (!title) return;
    setBusy(true);
    try {
      await upsertEventItem({
        id: item.id,
        event_id: item.event_id,
        kind: item.kind,
        title,
        place_name: editPlace.trim() || null,
        starts_at: item.starts_at ?? null,
        rsvp_deadline: item.rsvp_deadline ?? null,
        sort_order: item.sort_order,
      });
      setEditingId(null);
      setNotice(t("settlement.items.saved"));
      await load();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  async function removeItem(item: EventItem) {
    setBusy(true);
    try {
      await deleteEventItem(item.id);
      setNotice(t("settlement.items.deleted"));
      await load();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  const hasLunch = (items ?? []).some((i) => i.kind === "lunch");
  const hasDinner = (items ?? []).some((i) => i.kind === "dinner");
  const allowsGuests = (kind: EventItem["kind"]) =>
    kind === "lunch" || kind === "dinner" || kind === "other";
  const shareableAll: MealShareItem[] = mealShareItems(
    (items ?? []).map((i) => ({
      id: i.id,
      title: i.title,
      kind: i.kind,
      memberCount: i.attending_count ?? 0,
      guestCount: i.guest_count ?? 0,
      whenLabel: i.starts_at ? formatDateTimeLabel(i.starts_at, tz, locale) : null,
      placeName: i.place_name ?? null,
    })),
  );
  const selectedShareItems = shareSession
    ? filterMealShareItems(shareableAll, shareSession.itemIds)
    : [];
  const clubName = club?.name ?? t("settlement.share.clubFallback");
  const eventTitle = t("settlement.share.eventFallback");
  const shareLabels: MealShareLabels = {
    subtitle: t("settlement.share.subtitle"),
    sectionHeading: t("settlement.share.section"),
    members: (n) => t("settlement.share.members", { count: n }),
    guests: (n) => t("settlement.share.guests", { count: n }),
    totalHeads: (n) => t("settlement.share.totalHeads", { count: n }),
    headsInline: (m, g, total) =>
      t("settlement.share.headsInline", { members: m, guests: g, total }),
    footer: t("settlement.share.footer"),
    kindLabel: (kind) => t(`settlement.kind.${kind}`),
  };
  const buildText = () => buildMealShareText(clubName, eventTitle, selectedShareItems, shareLabels);
  const buildCard = (): CardImage => {
    const model = buildMealShareCardModel(clubName, eventTitle, selectedShareItems, shareLabels);
    return {
      ...listCardSize(model),
      fileName: t("settlement.share.fileName"),
      title: model.title,
      text: buildText(),
      draw: (ctx) => drawListCard(ctx, model),
    };
  };

  function openEventShare() {
    setShareSession({
      mode: "event",
      itemIds: shareableAll.map((i) => i.id!).filter(Boolean),
    });
  }

  function openItemShare(itemId: string) {
    setShareSession({ mode: "item", itemIds: [itemId] });
  }

  function toggleShareItem(itemId: string) {
    setShareSession((prev) => {
      if (!prev || prev.mode !== "event") return prev;
      const has = prev.itemIds.includes(itemId);
      return {
        mode: "event",
        itemIds: has ? prev.itemIds.filter((id) => id !== itemId) : [...prev.itemIds, itemId],
      };
    });
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <ScreenHeader
        title={t("settlement.items.title")}
        leading={{
          kind: "back",
          label: t("settlement.items.back"),
          onPress: () => router.back(),
        }}
        trailing={
          shareableAll.length > 0
            ? {
                label: t("settlement.share.action"),
                onPress: openEventShare,
              }
            : undefined
        }
      />
      <ScrollView contentContainerStyle={{ padding: theme.space[4], gap: theme.space[3] }}>
        {error ? <Banner tone="danger" message={t("settlement.items.loadError")} /> : null}
        {notice ? <Banner tone={queued ? "warning" : "info"} message={notice} /> : null}
        {isAdmin ? (
          <View
            style={{
              backgroundColor: theme.colors.surface,
              borderRadius: theme.radius.md,
              borderWidth: 1,
              borderColor: theme.colors.lineSoft,
              padding: theme.space[4],
              gap: theme.space[3],
            }}
          >
            <Text style={{ ...theme.text.heading, color: theme.colors.ink }}>
              {t("settlement.prepaid.title")}
            </Text>
            <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
              {t("settlement.prepaid.hint")}
            </Text>
            <TextInput
              value={prepaidAmount ? formatAmountComma(prepaidAmount) : ""}
              onChangeText={(v) => setPrepaidAmount(parseAmountDigits(v))}
              keyboardType="number-pad"
              accessibilityLabel={t("settlement.prepaid.amount")}
              placeholder={t("settlement.prepaid.amount")}
              placeholderTextColor={theme.colors.inkMuted}
              style={{
                borderWidth: 1,
                borderColor: theme.colors.lineSoft,
                borderRadius: theme.radius.sm,
                paddingHorizontal: theme.space[3],
                minHeight: theme.size.touchMin,
                ...theme.text.body,
                color: theme.colors.ink,
                ...tabularNums,
              }}
            />
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.space[2] }}>
              {(["to_dues", "refund", "extra_charge"] as const).map((p) => (
                <Chip
                  key={p}
                  label={t(`settlement.prepaid.${p}`)}
                  selected={prepaidPolicy === p}
                  onPress={() => setPrepaidPolicy(p)}
                />
              ))}
            </View>
            <Button
              label={t("settlement.prepaid.save")}
              disabled={busy}
              onPress={() => void savePrepaid()}
            />
            {id ? (
              <Button
                label={t("settlement.prepaid.openCollect")}
                variant="soft"
                disabled={busy}
                onPress={() => router.push(`/event/${id}/prepaid` as Href)}
                accessibilityLabel={t("settlement.prepaid.openCollect")}
              />
            ) : null}
          </View>
        ) : null}
        {items == null ? (
          <Skeleton height={120} />
        ) : items.length === 0 ? (
          <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
            {t("settlement.items.empty")}
          </Text>
        ) : (
          items.map((item) => {
            const attending = item.my_attending === true;
            const guests = myGuests[item.id] ?? 0;
            const guestNamesCsv = myGuestNames[item.id] ?? "";
            const roster = rosters[item.id] ?? [];
            const showRoster = isAdmin && (expanded[item.id] ?? false);
            const locked = lockedForMember(item);
            const metaBits = [
              item.starts_at ? formatDateTimeLabel(item.starts_at, tz, locale) : null,
              item.place_name,
              item.rsvp_deadline
                ? t("settlement.items.deadline", {
                    when: formatDateTimeLabel(item.rsvp_deadline, tz, locale),
                  })
                : null,
            ].filter(Boolean);

            return (
              <View
                key={item.id}
                style={{
                  backgroundColor: theme.colors.surface,
                  borderRadius: theme.radius.md,
                  borderWidth: 1,
                  borderColor: theme.colors.lineSoft,
                  padding: theme.space[4],
                  gap: theme.space[3],
                }}
              >
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "flex-start",
                    justifyContent: "space-between",
                    gap: theme.space[3],
                  }}
                >
                  <View style={{ flex: 1, gap: theme.space[1] }}>
                    <View
                      style={{ flexDirection: "row", alignItems: "center", gap: theme.space[2] }}
                    >
                      <Text
                        style={{ ...theme.text.bodyStrong, color: theme.colors.ink, flexShrink: 1 }}
                      >
                        {item.title}
                      </Text>
                      {!attending ? <Badge label={t("settlement.items.optedOut")} /> : null}
                    </View>
                    {metaBits.length > 0 ? (
                      <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
                        {metaBits.join(" · ")}
                      </Text>
                    ) : null}
                    <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
                      {t("settlement.items.headCount", {
                        members: item.attending_count,
                        guests: item.guest_count,
                      })}
                    </Text>
                  </View>
                  <Toggle
                    value={attending}
                    disabled={busy || locked}
                    accessibilityLabel={t("settlement.items.toggleMine", { title: item.title })}
                    onValueChange={(next) => void saveMine(item, next, guests, guestNamesCsv)}
                  />
                </View>

                {locked ? (
                  <Text style={{ ...theme.text.caption, color: theme.colors.warning }}>
                    {t("settlement.items.locked")}
                  </Text>
                ) : null}

                {attending && allowsGuests(item.kind) && !locked ? (
                  <View style={{ gap: theme.space[2] }}>
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: theme.space[2],
                      }}
                    >
                      <Text style={{ ...theme.text.label, color: theme.colors.ink }}>
                        {t("settlement.items.guestLabel")}
                      </Text>
                      <View
                        style={{ flexDirection: "row", alignItems: "center", gap: theme.space[2] }}
                      >
                        <Button
                          label="−"
                          variant="secondary"
                          disabled={busy || guests <= 0}
                          accessibilityLabel={t("settlement.items.guestDec")}
                          onPress={() => {
                            const next = Math.max(0, guests - 1);
                            void saveMine(item, true, next, guestNamesCsv);
                          }}
                        />
                        <Text
                          style={{
                            ...theme.text.bodyStrong,
                            color: theme.colors.ink,
                            minWidth: 28,
                            textAlign: "center",
                            ...tabularNums,
                          }}
                        >
                          {guests}
                        </Text>
                        <Button
                          label="+"
                          variant="secondary"
                          disabled={busy || guests >= 20}
                          accessibilityLabel={t("settlement.items.guestInc")}
                          onPress={() => {
                            const next = Math.min(20, guests + 1);
                            void saveMine(item, true, next, guestNamesCsv);
                          }}
                        />
                      </View>
                    </View>
                    {guests > 0 ? (
                      <TextInput
                        value={guestNamesCsv}
                        onChangeText={(v) => setMyGuestNames((prev) => ({ ...prev, [item.id]: v }))}
                        onBlur={() => void saveMine(item, true, guests, guestNamesCsv)}
                        placeholder={t("settlement.items.guestNamesPlaceholder")}
                        placeholderTextColor={theme.colors.inkMuted}
                        accessibilityLabel={t("settlement.items.guestNames")}
                        style={{
                          ...theme.text.body,
                          color: theme.colors.ink,
                          borderWidth: 1,
                          borderColor: theme.colors.lineSoft,
                          borderRadius: theme.radius.sm,
                          paddingHorizontal: theme.space[3],
                          minHeight: theme.size.touchMin,
                        }}
                      />
                    ) : null}
                  </View>
                ) : null}

                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.space[2] }}>
                  {item.kind !== "round" ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t("settlement.share.itemActionA11y", {
                        title: item.title,
                      })}
                      onPress={() => openItemShare(item.id)}
                      style={{ minHeight: theme.size.touchMin, justifyContent: "center" }}
                    >
                      <Text style={{ ...theme.text.label, color: theme.colors.brandText }}>
                        {t("settlement.share.itemAction")}
                      </Text>
                    </Pressable>
                  ) : null}
                  {isAdmin ? (
                    <>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t("settlement.items.openSettlement", {
                          title: item.title,
                        })}
                        onPress={() =>
                          router.push(`/event/${item.event_id}/settlement/${item.id}` as Href)
                        }
                        style={{ minHeight: theme.size.touchMin, justifyContent: "center" }}
                      >
                        <Text style={{ ...theme.text.label, color: theme.colors.brandText }}>
                          {t("settlement.items.settlementAction")}
                        </Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t("settlement.items.adminRoster", {
                          title: item.title,
                        })}
                        onPress={() =>
                          setExpanded((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
                        }
                        style={{ minHeight: theme.size.touchMin, justifyContent: "center" }}
                      >
                        <Text style={{ ...theme.text.label, color: theme.colors.brandText }}>
                          {showRoster
                            ? t("settlement.items.hideRoster")
                            : t("settlement.items.showRoster")}
                        </Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t("settlement.items.edit", { title: item.title })}
                        onPress={() => {
                          setEditingId(item.id);
                          setEditTitle(item.title);
                          setEditPlace(item.place_name ?? "");
                        }}
                        style={{ minHeight: theme.size.touchMin, justifyContent: "center" }}
                      >
                        <Text style={{ ...theme.text.label, color: theme.colors.brandText }}>
                          {t("settlement.items.editAction")}
                        </Text>
                      </Pressable>
                      {item.kind !== "round" ? (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={t("settlement.items.delete", {
                            title: item.title,
                          })}
                          onPress={() => void removeItem(item)}
                          style={{ minHeight: theme.size.touchMin, justifyContent: "center" }}
                        >
                          <Text style={{ ...theme.text.label, color: theme.colors.danger }}>
                            {t("settlement.items.deleteAction")}
                          </Text>
                        </Pressable>
                      ) : null}
                    </>
                  ) : null}
                </View>

                {editingId === item.id ? (
                  <View style={{ gap: theme.space[2] }}>
                    <TextInput
                      value={editTitle}
                      onChangeText={setEditTitle}
                      accessibilityLabel={t("settlement.items.editTitle")}
                      style={{
                        ...theme.text.body,
                        color: theme.colors.ink,
                        borderWidth: 1,
                        borderColor: theme.colors.lineSoft,
                        borderRadius: theme.radius.sm,
                        paddingHorizontal: theme.space[3],
                        minHeight: theme.size.touchMin,
                      }}
                    />
                    <TextInput
                      value={editPlace}
                      onChangeText={setEditPlace}
                      accessibilityLabel={t("settlement.items.editPlace")}
                      placeholder={t("settlement.items.placePlaceholder")}
                      placeholderTextColor={theme.colors.inkMuted}
                      style={{
                        ...theme.text.body,
                        color: theme.colors.ink,
                        borderWidth: 1,
                        borderColor: theme.colors.lineSoft,
                        borderRadius: theme.radius.sm,
                        paddingHorizontal: theme.space[3],
                        minHeight: theme.size.touchMin,
                      }}
                    />
                    <View style={{ flexDirection: "row", gap: theme.space[2] }}>
                      <View style={{ flex: 1 }}>
                        <Button
                          label={t("settlement.items.saveEdit")}
                          disabled={busy}
                          onPress={() => void saveEdit(item)}
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Button
                          label={t("settlement.items.cancelEdit")}
                          variant="secondary"
                          onPress={() => setEditingId(null)}
                        />
                      </View>
                    </View>
                  </View>
                ) : null}

                {showRoster ? (
                  <View style={{ gap: theme.space[3] }}>
                    <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
                      {t(
                        item.kind === "lunch" || item.kind === "dinner"
                          ? "settlement.items.adminHintMeal"
                          : "settlement.items.adminHint",
                      )}
                    </Text>
                    {(() => {
                      const mealKind = item.kind === "lunch" || item.kind === "dinner";
                      const { unanswered } = mealKind
                        ? mealCheckRows(roster, rsvpRoster)
                        : { unanswered: [] as EventRsvpRosterMember[] };
                      if (roster.length === 0 && unanswered.length === 0) {
                        return (
                          <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
                            {t("settlement.items.rosterEmpty")}
                          </Text>
                        );
                      }
                      return (
                        <>
                          {roster.map((row) => {
                            const a11yName = row.is_placeholder
                              ? `${row.name}, ${t("roster.badgeNotJoined")}`
                              : row.name;
                            return (
                              <View
                                key={row.user_id}
                                style={{
                                  flexDirection: "row",
                                  alignItems: "center",
                                  justifyContent: "space-between",
                                  gap: theme.space[2],
                                }}
                              >
                                <View
                                  style={{
                                    flexDirection: "row",
                                    alignItems: "center",
                                    gap: theme.space[2],
                                    flex: 1,
                                  }}
                                >
                                  <Text
                                    numberOfLines={1}
                                    style={{
                                      ...theme.text.label,
                                      fontFamily: fontFamily.semibold,
                                      color: theme.colors.ink,
                                      flexShrink: 1,
                                    }}
                                  >
                                    {row.name}
                                  </Text>
                                  {row.is_placeholder ? (
                                    <Badge label={t("roster.badgeNotJoined")} />
                                  ) : null}
                                  {!row.attending ? (
                                    <Badge label={t("settlement.items.optedOut")} />
                                  ) : null}
                                </View>
                                <Toggle
                                  value={row.attending}
                                  disabled={busy}
                                  accessibilityLabel={t("settlement.items.toggleMember", {
                                    name: a11yName,
                                    title: item.title,
                                  })}
                                  onValueChange={(next) => void saveMember(item, row, next)}
                                />
                              </View>
                            );
                          })}
                          {unanswered.map((m) => {
                            const a11yName = m.is_placeholder
                              ? `${m.name}, ${t("roster.badgeNotJoined")}`
                              : m.name;
                            return (
                              <View
                                key={m.user_id}
                                style={{
                                  flexDirection: "row",
                                  alignItems: "center",
                                  justifyContent: "space-between",
                                  gap: theme.space[2],
                                }}
                              >
                                <View
                                  style={{
                                    flexDirection: "row",
                                    alignItems: "center",
                                    gap: theme.space[2],
                                    flex: 1,
                                  }}
                                >
                                  <Text
                                    numberOfLines={1}
                                    style={{
                                      ...theme.text.label,
                                      fontFamily: fontFamily.semibold,
                                      color: theme.colors.ink,
                                      flexShrink: 1,
                                    }}
                                  >
                                    {m.name}
                                  </Text>
                                  {m.is_placeholder ? (
                                    <Badge label={t("roster.badgeNotJoined")} />
                                  ) : null}
                                  <Badge label={t("events.detail.unanswered")} />
                                </View>
                                <Button
                                  label={t("events.detail.markGoingAndCheck")}
                                  variant="soft"
                                  disabled={busy}
                                  accessibilityLabel={t("events.detail.markGoingAndCheckA11y", {
                                    name: a11yName,
                                    title: item.title,
                                  })}
                                  onPress={() => void checkUnanswered(item, m)}
                                />
                              </View>
                            );
                          })}
                        </>
                      );
                    })()}
                  </View>
                ) : null}
              </View>
            );
          })
        )}

        {isAdmin && !hasLunch ? (
          <Button
            label={t("settlement.items.addLunch")}
            size="lg"
            disabled={busy}
            onPress={() => void addMeal("lunch")}
          />
        ) : null}
        {isAdmin && hasLunch && !hasDinner ? (
          <Button
            label={t("settlement.items.addDinner")}
            size="lg"
            disabled={busy}
            onPress={() => void addMeal("dinner")}
          />
        ) : null}
        {shareableAll.length > 0 ? (
          <Button
            label={t("settlement.share.action")}
            variant="secondary"
            disabled={busy}
            accessibilityLabel={t("settlement.share.action")}
            onPress={openEventShare}
          />
        ) : null}
      </ScrollView>
      <BottomSheet
        visible={shareSession != null}
        title={t("settlement.share.title")}
        closeLabel={t("settlement.share.close")}
        onClose={() => setShareSession(null)}
      >
        {shareSession?.mode === "event" && shareableAll.length > 1 ? (
          <View style={{ gap: theme.space[2] }}>
            <Text style={{ ...theme.text.label, color: theme.colors.ink }}>
              {t("settlement.share.pickItems")}
            </Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.space[2] }}>
              {shareableAll.map((row) => {
                const id = row.id!;
                const selected = shareSession.itemIds.includes(id);
                return (
                  <Chip
                    key={id}
                    label={row.title}
                    selected={selected}
                    accessibilityLabel={t("settlement.share.pickItem", { title: row.title })}
                    onPress={() => toggleShareItem(id)}
                  />
                );
              })}
            </View>
          </View>
        ) : null}
        {selectedShareItems.length > 0 ? (
          <ShareActions
            title={eventTitle}
            buildText={buildText}
            buildCard={canRenderCardImage ? buildCard : undefined}
          />
        ) : (
          <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
            {t("settlement.share.pickItems")}
          </Text>
        )}
      </BottomSheet>
    </View>
  );
}
