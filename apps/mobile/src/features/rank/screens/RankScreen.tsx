import { router, type Href } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, Text, View } from "react-native";

import { useAuth } from "../../../lib/auth/AuthContext";
import { Banner } from "../../../ui/Banner";
import { EmptyState } from "../../../ui/EmptyState";
import { LevelAvatar } from "../../../ui/LevelAvatar";
import { RankList } from "../../../ui/RankList";
import { SectionLabel } from "../../../ui/SectionLabel";
import { SegmentedControl } from "../../../ui/SegmentedControl";
import { useTheme } from "../../../ui/theme";
import { fontFamily, tabularNums } from "../../../ui/tokens";
import { useClubStore } from "../../club/clubStore";
import {
  getLeaderboard,
  listSeasons,
  type LeaderboardMetric,
  type LeaderboardRow,
  type SeasonRow,
} from "../api";
import { preferredHandicapKind, totalGames } from "../preferredHandicapKind";
import {
  displayName,
  formatDelta,
  formatScore,
  gamesLine,
  provisionalLine,
  isEloLike,
  provisionalMin,
  rowMeta,
} from "../rankView";

type Filter = "season" | "all";

/** SCR-301 랭킹 — 목업 Ranking (IMPLEMENTATION_GUIDE §5.4, FR-B04·B05·B24) */
export function RankScreen() {
  const { t, i18n } = useTranslation();
  const tr = (key: string, opts?: Record<string, unknown>) => t(key, opts ?? {});
  const theme = useTheme();
  const { user } = useAuth();
  const clubId = useClubStore((s) => s.activeClubId);
  const clubs = useClubStore((s) => s.clubs);
  const club = clubs.find((c) => c.id === clubId);
  const [rows, setRows] = useState<LeaderboardRow[]>([]);
  const [seasons, setSeasons] = useState<SeasonRow[] | null>(null);
  const [picked, setPicked] = useState<Filter | null>(null);
  const [handicapKind, setHandicapKind] = useState<"screen" | "field">("screen");
  const [kindReady, setKindReady] = useState(false);
  const [error, setError] = useState(false);
  const userPickedKind = useRef(false);
  const locale = i18n.language;

  const isGolf = club?.sport === "golf";
  const isBadminton = club?.sport === "badminton";
  // FR-I12: 배드민턴은 bm_doubles, 족구는 elo, 골프는 핸디
  const metric: LeaderboardMetric = isGolf
    ? handicapKind === "screen"
      ? "handicap_screen"
      : "handicap_field"
    : isBadminton
      ? "bm_doubles"
      : "elo";

  const activeSeason = useMemo(
    () => seasons?.find((s) => !s.closed_at) ?? seasons?.[0] ?? null,
    [seasons],
  );
  // 목업: 시즌이 있으면 시즌이 먼저, 없으면 전체 기간
  const filter: Filter = picked ?? (activeSeason ? "season" : "all");

  // 골프: 기록이 있는 쪽(필드/스크린)을 기본 탭으로
  useEffect(() => {
    userPickedKind.current = false;
    setPicked(null);
    setSeasons(null);
    setRows([]);
    if (!clubId) {
      setKindReady(false);
      return;
    }
    if (!isGolf) {
      setHandicapKind("screen");
      setKindReady(true);
      return;
    }
    let cancelled = false;
    setKindReady(false);
    void (async () => {
      try {
        const seasonList = await listSeasons(clubId);
        if (cancelled) return;
        setSeasons(seasonList);
        const season = seasonList.find((s) => !s.closed_at) ?? seasonList[0] ?? null;
        const seasonId = season?.id ?? null;
        const [screenRows, fieldRows] = await Promise.all([
          getLeaderboard(clubId, { metric: "handicap_screen", seasonId, limit: 50 }),
          getLeaderboard(clubId, { metric: "handicap_field", seasonId, limit: 50 }),
        ]);
        if (cancelled || userPickedKind.current) return;
        setHandicapKind(preferredHandicapKind(totalGames(screenRows), totalGames(fieldRows)));
      } catch {
        if (!cancelled && !userPickedKind.current) setHandicapKind("screen");
      } finally {
        if (!cancelled) setKindReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [clubId, isGolf]);

  const reload = useCallback(async () => {
    if (!clubId || !kindReady) return;
    setError(false);
    const seasonList = seasons ?? (await listSeasons(clubId));
    if (!seasons) setSeasons(seasonList);
    const season = seasonList.find((s) => !s.closed_at) ?? seasonList[0] ?? null;
    const effective = picked ?? (season ? "season" : "all");
    setRows(
      await getLeaderboard(clubId, {
        seasonId: effective === "season" ? (season?.id ?? null) : null,
        metric,
      }),
    );
  }, [clubId, picked, metric, seasons, kindReady]);

  useEffect(() => {
    if (!kindReady) return;
    void reload().catch(() => setError(true));
  }, [reload, kindReady]);

  const mine = useMemo(() => rows.find((r) => r.user.id === user?.id) ?? null, [rows, user?.id]);

  if (!clubId) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.colors.bg, justifyContent: "center" }}>
        <EmptyState
          message={t("rank.noClub")}
          actionLabel={t("rank.refresh")}
          onAction={() => undefined}
        />
      </View>
    );
  }

  const openMember = (id: string) => router.push(`/rank/member/${id}` as Href);

  const myCard = () => {
    if (!mine) return null;
    const initial = (mine.user.nickname ?? "?").slice(0, 1);
    const delta = formatDelta(mine.delta_30d, metric, locale);
    const headline = mine.provisional
      ? provisionalLine(mine, metric, tr)
      : t("rank.myHeadline", {
          rank: mine.rank ?? "–",
          score: formatScore(mine.value, metric, locale),
        });
    const detail = mine.provisional
      ? t(isEloLike(metric) ? "rank.myProvisionalHint" : "rank.myProvisionalHintGolf", {
          count: Math.max(provisionalMin(metric) - mine.games, 1),
        })
      : [
          delta.text === "–" ? null : t("rank.myDelta", { delta: delta.text }),
          gamesLine(mine, metric, tr, "card"),
        ]
          .filter(Boolean)
          .join(" · ");
    // 리프레시 T-212: 내 순위는 ink 면 + 아이보리 글자 + 브라스 링 (랭킹만)
    const detailColor =
      !mine.provisional && delta.tone === "success"
        ? theme.colors.success
        : !mine.provisional && delta.tone === "warning"
          ? theme.colors.warning
          : theme.colors.lineStrong;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[t("rank.my"), headline, detail].join(", ")}
        onPress={() => openMember(mine.user.id)}
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: theme.space[4],
          padding: theme.space[4] + 2,
          backgroundColor: theme.colors.ink,
          borderRadius: theme.radius.lg - 4,
        }}
      >
        <LevelAvatar
          size="lg"
          tone="onInk"
          label={initial}
          level={club?.level ?? 1}
          badgeLabel={t("rank.levelBadge", { level: club?.level ?? 1 })}
        />
        <View style={{ flex: 1, gap: theme.space[1] }}>
          <Text style={{ ...theme.text.caption, color: theme.colors.lineStrong }}>
            {t("rank.my")}
          </Text>
          <Text
            style={{
              ...(mine.provisional ? theme.text.bodyStrong : theme.text.title),
              fontFamily: fontFamily.bold,
              ...tabularNums,
              color: theme.colors.bg,
            }}
          >
            {headline}
          </Text>
          <Text
            style={{
              ...theme.text.caption,
              fontFamily: fontFamily.semibold,
              color: detailColor,
            }}
          >
            {detail}
          </Text>
        </View>
      </Pressable>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <ScrollView
        contentContainerStyle={{
          padding: theme.space[4],
          gap: theme.space[3],
          paddingBottom: theme.space[8],
        }}
      >
        {activeSeason ? (
          <SectionLabel tone="strong">{activeSeason.name}</SectionLabel>
        ) : null}
        <Text
          accessibilityRole="header"
          style={{
            ...theme.text.title,
            fontFamily: fontFamily.bold,
            color: theme.colors.ink,
            marginTop: activeSeason ? -theme.space[1] : 0,
          }}
        >
          {t("rank.title", {
            sport: isGolf
              ? t("rank.sport.golf")
              : isBadminton
                ? t("rank.sport.badminton")
                : t("rank.sport.jokgu"),
          })}
        </Text>
        {activeSeason ? (
          <SegmentedControl
            accessibilityLabel={t("rank.periodLabel")}
            value={filter}
            onChange={(v) => setPicked(v as Filter)}
            options={[
              { value: "season", label: activeSeason.name },
              { value: "all", label: t("rank.filterAllTime") },
            ]}
          />
        ) : null}
        {isGolf ? (
          <SegmentedControl
            accessibilityLabel={t("rank.handicapKind.label")}
            value={handicapKind}
            onChange={(v) => {
              userPickedKind.current = true;
              setHandicapKind(v as "screen" | "field");
            }}
            options={[
              { value: "field", label: t("rank.handicapKind.field") },
              { value: "screen", label: t("rank.handicapKind.screen") },
            ]}
          />
        ) : null}
        {error ? <Banner tone="danger" message={t("rank.error")} /> : null}
        {myCard()}
        {rows.length > 0 ? (
          <RankList
            accessibilityLabel={t("rank.list")}
            rows={rows.map((r) => {
              const isMe = r.user.id === user?.id;
              const name = displayName(r, isMe, tr);
              const meta = rowMeta(r, metric, tr);
              const score = r.provisional ? "–" : formatScore(r.value, metric, locale);
              const change = r.provisional ? undefined : formatDelta(r.delta_30d, metric, locale);
              const rank = r.provisional || r.rank === null ? "–" : String(r.rank);
              return {
                key: r.user.id,
                rank,
                highlight: rank === "1",
                mine: isMe,
                initial: (r.user.nickname ?? "?").slice(0, 1),
                name,
                meta,
                value: score,
                change,
                onPress: () => openMember(r.user.id),
                accessibilityHint: t("rank.rowHint"),
                accessibilityLabel: [
                  rank === "–" ? null : t("rank.rankLabel", { rank }),
                  name,
                  meta,
                  r.provisional ? null : score,
                  change && change.text !== "–" ? change.text : null,
                ]
                  .filter(Boolean)
                  .join(", "),
              };
            })}
          />
        ) : error || seasons === null ? null : (
          <EmptyState
            message={t("rank.empty")}
            actionLabel={t("rank.refresh")}
            onAction={() => void reload().catch(() => setError(true))}
          />
        )}
        <View style={{ gap: theme.space[1], paddingTop: theme.space[2] }}>
          <Pressable
            accessibilityRole="link"
            accessibilityLabel={t("rank.howItWorks")}
            onPress={() => router.push("/rank/how-it-works" as Href)}
            style={{ minHeight: theme.size.touchMin, justifyContent: "center" }}
          >
            <Text
              style={{ ...theme.text.label, color: theme.colors.brandText, textAlign: "center" }}
            >
              {t("rank.howItWorks")}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="link"
            accessibilityLabel={t("rank.seasonsTitle")}
            onPress={() => router.push("/rank/seasons" as Href)}
            style={{ minHeight: theme.size.touchMin, justifyContent: "center" }}
          >
            <Text
              style={{ ...theme.text.caption, color: theme.colors.inkMuted, textAlign: "center" }}
            >
              {t("rank.seasonsTitle")}
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    </View>
  );
}
