import { router } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, Text, View } from "react-native";

import { useAuth } from "../../../lib/auth/AuthContext";
import { deviceTimeZone } from "../../../lib/datetime";
import { Banner } from "../../../ui/Banner";
import { Button } from "../../../ui/Button";
import { EmptyState } from "../../../ui/EmptyState";
import { LineIcon } from "../../../ui/LineIcon";
import { Skeleton } from "../../../ui/Skeleton";
import { useTheme } from "../../../ui/theme";
import { fontFamily } from "../../../ui/tokens";
import { useClubStore } from "../../club/clubStore";
import { listClubMembers } from "../../club/membersApi";
import { confirmMatch } from "../../matches/api";
import { needsMyConfirmation } from "../../matches/pending";
import { useBarCountsRefresh } from "../../navigation/useBarCounts";
import { listMyEloDeltas, listRecordFeed, type FeedMatch } from "../api";
import {
  buildPendingCard,
  buildRecentRow,
  type PendingCard,
  type RecentRow,
  type RecentTone,
} from "../recordView";

type Loaded = {
  matches: FeedMatch[];
  names: Record<string, string>;
  deltas: Record<string, number>;
};

/** SCR-201 기록 탭 — 목업 Record (IMPLEMENTATION_GUIDE §5.3) */
export function RecordScreen() {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const { user } = useAuth();
  const clubId = useClubStore((s) => s.activeClubId);
  const clubSport = useClubStore(
    (s) => s.clubs.find((c) => c.id === s.activeClubId)?.sport ?? "jokgu",
  );
  const locale = i18n?.language ?? "ko";
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!clubId || !user?.id) return;
    setError(false);
    try {
      const [matches, members] = await Promise.all([
        listRecordFeed(clubId, user.id),
        listClubMembers(clubId),
      ]);
      const deltas = await listMyEloDeltas(
        clubId,
        user.id,
        matches.filter((m) => m.status === "confirmed" && m.sport !== "golf").map((m) => m.id),
      ).catch(() => ({}));
      setData({
        matches,
        names: Object.fromEntries(members.map((m) => [m.user_id, m.name])),
        deltas,
      });
    } catch {
      setError(true);
    }
  }, [clubId, user?.id]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const view = useMemo(() => {
    if (!data || !user?.id) return null;
    const ctx = {
      me: user.id,
      names: data.names,
      now: Date.now(),
      timeZone: deviceTimeZone(),
      locale,
      t: (key: string, opts?: Record<string, unknown>) => t(key, opts ?? {}),
    };
    const pending = data.matches.filter((m) => {
      const side = (uid: string) =>
        m.match_participants.find((p) => p.user_id === uid)?.side ?? null;
      return needsMyConfirmation({
        status: m.status,
        enteredBy: m.entered_by,
        mySide: side(user.id),
        enteredSide: side(m.entered_by),
        userId: user.id,
        sport: m.sport,
      });
    });
    return {
      pending: pending.map((m) => buildPendingCard(m, ctx)),
      recent: data.matches.map((m) => buildRecentRow(m, data.deltas[m.id], ctx)),
    };
  }, [data, user?.id, locale, t]);

  async function onConfirm(matchId: string) {
    setBusyId(matchId);
    setError(false);
    try {
      await confirmMatch(matchId);
      await reload();
      useBarCountsRefresh.getState().refresh();
    } catch {
      setError(true);
    } finally {
      setBusyId(null);
    }
  }

  function goRecord() {
    router.push(clubSport === "golf" ? "/match/new/golf" : "/match/new/jokgu");
  }

  if (!clubId) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.colors.bg, justifyContent: "center" }}>
        <EmptyState
          message={t("record.noClub")}
          actionLabel={t("record.refresh")}
          onAction={() => undefined}
        />
      </View>
    );
  }

  const heading = { ...theme.text.heading, color: theme.colors.ink } as const;

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <ScrollView
        contentContainerStyle={{
          padding: theme.space[4],
          paddingBottom: theme.size.buttonLg + theme.space[8],
          gap: theme.space[3],
        }}
      >
        <Text accessibilityRole="header" style={{ ...theme.text.title, color: theme.colors.ink }}>
          {t("record.title")}
        </Text>
        {error ? (
          <>
            <Banner tone="danger" message={t("record.error")} />
            <Button label={t("record.refresh")} variant="secondary" onPress={() => void reload()} />
          </>
        ) : null}
        {!view && !error ? (
          <>
            <Skeleton height={theme.size.touchMin * 3} />
            <Skeleton height={theme.size.touchMin * 2} />
          </>
        ) : null}
        {view && view.pending.length > 0 ? (
          <>
            <Text accessibilityRole="header" style={{ ...heading, marginTop: theme.space[2] }}>
              {t("record.pending.title", { n: view.pending.length })}
            </Text>
            {view.pending.map((card) => (
              <PendingMatchCard
                key={card.id}
                card={card}
                busy={busyId === card.id}
                onConfirm={() => void onConfirm(card.id)}
                onDispute={() => router.push(`/match/${card.id}`)}
              />
            ))}
          </>
        ) : null}
        {view ? (
          view.recent.length === 0 ? (
            <EmptyState
              message={t("record.empty")}
              actionLabel={t("record.firstCta")}
              onAction={goRecord}
            />
          ) : (
            <>
              <Text accessibilityRole="header" style={{ ...heading, marginTop: theme.space[3] }}>
                {t("record.recent")}
              </Text>
              <View
                style={{
                  backgroundColor: theme.colors.surface,
                  borderRadius: theme.radius.md,
                  paddingHorizontal: theme.space[4],
                }}
              >
                {view.recent.map((row, i) => (
                  <RecentMatchRow
                    key={row.id}
                    row={row}
                    first={i === 0}
                    onPress={() => router.push(`/match/${row.id}`)}
                  />
                ))}
              </View>
            </>
          )
        ) : null}
      </ScrollView>
      <View
        style={{
          position: "absolute",
          left: theme.space[4],
          right: theme.space[4],
          bottom: theme.space[4],
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("record.cta")}
          onPress={goRecord}
          style={({ pressed }) => ({
            minHeight: theme.size.buttonLg,
            borderRadius: theme.radius.md,
            backgroundColor: theme.colors.brand,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: theme.space[2],
            opacity: pressed ? 0.85 : 1,
            ...theme.shadow.float,
          })}
        >
          <LineIcon
            name="plus"
            color={theme.colors.onBrand}
            size={theme.space[4] + theme.space[1]}
          />
          <Text
            style={{
              ...theme.text.bodyStrong,
              fontFamily: fontFamily.bold,
              color: theme.colors.onBrand,
            }}
          >
            {t("record.cta")}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

function PendingMatchCard({
  card,
  busy,
  onConfirm,
  onDispute,
}: {
  card: PendingCard;
  busy: boolean;
  onConfirm: () => void;
  onDispute: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const team = { ...theme.text.bodyStrong, fontFamily: fontFamily.bold, color: theme.colors.ink };
  return (
    <View
      accessibilityLabel={t("record.pendingCardLabel", { header: card.header })}
      style={{
        backgroundColor: theme.colors.surface,
        borderRadius: theme.radius.md,
        padding: theme.space[4],
        ...theme.shadow.card,
      }}
    >
      <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>{card.header}</Text>
      {card.jokgu ? (
        <>
          <View
            style={{
              marginTop: theme.space[2],
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <Text style={team}>{card.jokgu.left.label}</Text>
            <Text
              style={{
                ...theme.text.display,
                fontVariant: ["tabular-nums"],
                color: theme.colors.ink,
              }}
            >
              {card.jokgu.score}
            </Text>
            <Text style={team}>{card.jokgu.right.label}</Text>
          </View>
          {card.jokgu.sets ? (
            <Text
              style={{ ...theme.text.caption, color: theme.colors.inkMuted, textAlign: "center" }}
            >
              {card.jokgu.sets}
            </Text>
          ) : null}
        </>
      ) : null}
      {card.golf ? (
        <>
          <Text
            style={{ ...theme.text.bodyStrong, color: theme.colors.ink, marginTop: theme.space[1] }}
          >
            {card.golf.title}
          </Text>
          <Text
            style={{
              ...theme.text.label,
              fontFamily: fontFamily.regular,
              color: theme.colors.inkMuted,
            }}
          >
            {card.golf.scores}
          </Text>
        </>
      ) : null}
      <View style={{ marginTop: theme.space[3], flexDirection: "row", gap: theme.space[2] }}>
        <View style={{ flex: 2 }}>
          <Button label={t("record.confirm")} onPress={onConfirm} loading={busy} />
        </View>
        <View style={{ flex: 1 }}>
          <Button label={t("record.dispute")} variant="danger-outline" onPress={onDispute} />
        </View>
      </View>
    </View>
  );
}

const TONE_ICON: Record<RecentTone, "clock" | "check"> = {
  waiting: "clock",
  disputed: "clock",
  confirmed: "check",
};

function RecentMatchRow({
  row,
  first,
  onPress,
}: {
  row: RecentRow;
  first: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const toneColor =
    row.tone === "confirmed"
      ? theme.colors.success
      : row.tone === "waiting"
        ? theme.colors.warning
        : theme.colors.danger;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${row.title}, ${row.meta}`}
      onPress={onPress}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: theme.space[3],
        minHeight: theme.size.touchMin + theme.space[4],
        borderTopWidth: first ? 0 : 1,
        borderTopColor: theme.colors.line,
      }}
    >
      <LineIcon name={TONE_ICON[row.tone]} color={toneColor} />
      <View style={{ flex: 1 }}>
        <Text style={{ ...theme.text.bodyStrong, color: theme.colors.ink }}>{row.title}</Text>
        <Text
          style={{
            ...theme.text.caption,
            color: row.tone === "confirmed" ? theme.colors.inkMuted : toneColor,
          }}
        >
          {row.meta}
        </Text>
      </View>
    </Pressable>
  );
}
