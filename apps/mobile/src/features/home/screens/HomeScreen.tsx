import { router, type Href } from "expo-router";
import { useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, Text, View } from "react-native";

import { useAuth } from "../../../lib/auth/AuthContext";
import { Card } from "../../../ui/Card";
import { RankList } from "../../../ui/RankList";
import { SectionLabel } from "../../../ui/SectionLabel";
import { useTheme } from "../../../ui/theme";
import { fontFamily } from "../../../ui/tokens";
import { useClubStore } from "../../club/clubStore";
import { listPinnedNotices } from "../../notices/api";
import {
  getLeaderboard,
  listSeasons,
  type LeaderboardMetric,
  type LeaderboardRow,
} from "../../rank/api";
import { preferredHandicapKind, totalGames } from "../../rank/preferredHandicapKind";
import { displayName, formatScore } from "../../rank/rankView";
import { Banner } from "../../../ui/Banner";
import {
  getClubCoverInfo,
  getHomeBlockOrder,
  getHomeLayoutEditor,
  getPublishedCustomText,
  type ClubCoverInfo,
} from "../api";
import { ActivityFeedCard } from "../components/ActivityFeedCard";
import { ClubCover } from "../components/ClubCover";
import { CustomTextCard } from "../components/CustomTextCard";
import { DuesStatusCard } from "../components/DuesStatusCard";
import { GalleryCard } from "../components/GalleryCard";
import { HallOfFameCard } from "../components/HallOfFameCard";
import { MyStatsCards } from "../components/MyStatsCards";
import { NextEventCard } from "../components/NextEventCard";
import { PinnedNoticeCard } from "../components/PinnedNoticeCard";
import { RulesShortcutCard } from "../components/RulesShortcutCard";
import { SetupCard } from "../components/SetupCard";
import { DEFAULT_HOME_BLOCKS, type HomeBlockKey } from "../homeLayout";
import { useHomePreviewStore } from "../previewStore";

type Pinned = Awaited<ReturnType<typeof listPinnedNotices>>[number];

/** SCR-101 클럽 홈 — 블록 9종·커버 (T-066, FR-E01~E03) */
export function HomeScreen() {
  const { t, i18n } = useTranslation();
  const tr = (key: string, opts?: Record<string, unknown>) => t(key, opts ?? {});
  const theme = useTheme();
  const { activeClubId, clubs } = useClubStore();
  const { user } = useAuth();
  const club = clubs.find((c) => c.id === activeClubId);
  const role = club?.role;
  const isAdmin = role === "owner" || role === "admin";
  const previewDraft = useHomePreviewStore((s) => s.previewDraft);
  const setPreviewDraft = useHomePreviewStore((s) => s.setPreviewDraft);
  const [pinned, setPinned] = useState<Pinned[]>([]);
  const [top3, setTop3] = useState<LeaderboardRow[]>([]);
  const [metric, setMetric] = useState<LeaderboardMetric>("elo");
  const [seasonLabel, setSeasonLabel] = useState<string | null>(null);
  const [blockOrder, setBlockOrder] = useState<HomeBlockKey[]>(DEFAULT_HOME_BLOCKS);
  const [cover, setCover] = useState<ClubCoverInfo | null>(null);
  const [customText, setCustomText] = useState<string | null>(null);
  const locale = i18n.language ?? "ko";

  useEffect(() => {
    if (!activeClubId || !club) {
      setPinned([]);
      setTop3([]);
      setBlockOrder(DEFAULT_HOME_BLOCKS);
      setSeasonLabel(null);
      setCover(null);
      setCustomText(null);
      return;
    }
    void listPinnedNotices(activeClubId)
      .then(setPinned)
      .catch(() => setPinned([]));
    void getHomeBlockOrder(activeClubId, { preferDraft: previewDraft && isAdmin })
      .then(setBlockOrder)
      .catch(() => setBlockOrder(DEFAULT_HOME_BLOCKS));
    void getClubCoverInfo(activeClubId)
      .then(setCover)
      .catch(() => setCover(null));
    if (previewDraft && isAdmin) {
      void getHomeLayoutEditor(activeClubId)
        .then((ed) => {
          const text = ed.blocks.find((b) => b.key === "custom_text" && b.enabled)?.config.text;
          setCustomText(text?.trim() ? text : null);
        })
        .catch(() => setCustomText(null));
    } else {
      void getPublishedCustomText(activeClubId)
        .then(setCustomText)
        .catch(() => setCustomText(null));
    }

    let cancelled = false;
    void (async () => {
      try {
        const seasons = await listSeasons(activeClubId);
        const active = seasons.find((s) => !s.closed_at) ?? seasons[0] ?? null;
        if (!cancelled) setSeasonLabel(active?.name ?? null);

        let nextMetric: LeaderboardMetric =
          club.sport === "golf"
            ? "handicap_field"
            : club.sport === "badminton"
              ? "bm_doubles"
              : "elo";
        if (club.sport === "golf") {
          const seasonId = active?.id ?? null;
          const [screenRows, fieldRows] = await Promise.all([
            getLeaderboard(activeClubId, { metric: "handicap_screen", seasonId, limit: 50 }),
            getLeaderboard(activeClubId, { metric: "handicap_field", seasonId, limit: 50 }),
          ]);
          nextMetric =
            preferredHandicapKind(totalGames(screenRows), totalGames(fieldRows)) === "screen"
              ? "handicap_screen"
              : "handicap_field";
        }
        const rows = await getLeaderboard(activeClubId, {
          metric: nextMetric,
          seasonId: active?.id ?? null,
          limit: 10,
        });
        if (cancelled) return;
        setMetric(nextMetric);
        setTop3(rows.filter((r) => !r.provisional).slice(0, 3));
      } catch {
        if (!cancelled) {
          setTop3([]);
          setSeasonLabel(null);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeClubId, club, previewDraft, isAdmin]);

  function rankingTitle() {
    const metricKey =
      metric === "handicap_field"
        ? "home.ranking.metricField"
        : metric === "handicap_screen"
          ? "home.ranking.metricScreen"
          : metric === "bm_doubles"
            ? "home.ranking.metricBm"
            : "home.ranking.metricElo";
    if (seasonLabel) {
      return t("home.ranking.seasonMetric", {
        season: seasonLabel,
        metric: t(metricKey),
      });
    }
    return t("homeBlock.ranking_top3");
  }

  function renderBlock(key: HomeBlockKey): ReactNode {
    if (key === "next_event") {
      return activeClubId ? <NextEventCard clubId={activeClubId} isAdmin={isAdmin} /> : null;
    }
    if (key === "pinned_notice") {
      if (pinned.length === 0) return null;
      return (
        <View
          accessibilityLabel={t("homeBlock.pinned_notice")}
          style={{ gap: theme.space[2] }}
        >
          <Text
            accessibilityRole="header"
            style={{ position: "absolute", width: 1, height: 1, opacity: 0 }}
          >
            {t("homeBlock.pinned_notice")}
          </Text>
          {pinned.map((item) => (
            <PinnedNoticeCard key={item.id} item={item} />
          ))}
        </View>
      );
    }
    if (key === "rules_shortcut") {
      return <RulesShortcutCard />;
    }
    if (key === "activity_feed") {
      return <ActivityFeedCard />;
    }
    if (key === "hall_of_fame") {
      return <HallOfFameCard />;
    }
    if (key === "gallery") {
      return <GalleryCard />;
    }
    if (key === "dues_status") {
      return isAdmin && activeClubId ? <DuesStatusCard clubId={activeClubId} /> : null;
    }
    if (key === "custom_text") {
      return customText ? <CustomTextCard text={customText} /> : null;
    }
    return (
      <Card accessibilityLabel={t("homeBlock.ranking_top3")}>
        <RankList
          embedded
          accessibilityLabel={t("homeBlock.ranking_top3")}
          header={
            <View
              style={{
                flexDirection: "row",
                justifyContent: "space-between",
                alignItems: "baseline",
              }}
            >
              <SectionLabel tone="strong" accessibilityLabel={t("homeBlock.ranking_top3")}>
                {rankingTitle()}
              </SectionLabel>
              <Pressable
                accessibilityRole="link"
                accessibilityLabel={t("home.ranking.seeAll")}
                onPress={() => router.push("/(tabs)/rank" as Href)}
                style={{ minHeight: theme.size.touchMin, justifyContent: "center" }}
              >
                <Text
                  style={{
                    ...theme.text.caption,
                    fontFamily: fontFamily.semibold,
                    color: theme.colors.brandText,
                  }}
                >
                  {t("home.ranking.seeAll")}
                </Text>
              </Pressable>
            </View>
          }
          rows={
            top3.length === 0
              ? []
              : top3.map((row) => ({
                  key: row.user.id,
                  rank: String(row.rank ?? "–"),
                  highlight: row.rank === 1,
                  name: displayName(row, row.user.id === user?.id, tr),
                  value: formatScore(row.value, metric, locale),
                  accessibilityLabel: row.user.nickname ?? row.user.id,
                  onPress: () => router.push(`/rank/member/${row.user.id}` as Href),
                }))
          }
        />
        {top3.length === 0 ? (
          <Text
            style={{
              ...theme.text.body,
              color: theme.colors.inkMuted,
              paddingTop: theme.space[2],
            }}
          >
            {t("homeBlock.ranking_top3_empty")}
          </Text>
        ) : null}
      </Card>
    );
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.colors.bg }}
      contentContainerStyle={{ paddingBottom: theme.space[8], gap: 0 }}
    >
      {cover ? (
        <ClubCover
          info={cover}
          isAdmin={isAdmin}
          onEdit={() => router.push("/club/edit-home" as Href)}
        />
      ) : null}
      <View
        style={{
          marginTop: cover ? -theme.space[8] - theme.space[2] : 0,
          paddingHorizontal: theme.space[4],
          gap: theme.space[3] + 2,
        }}
      >
        {previewDraft && isAdmin ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("home.previewDone")}
            onPress={() => setPreviewDraft(false)}
          >
            <Banner tone="info" message={t("home.previewBanner")} />
          </Pressable>
        ) : null}
        {isAdmin && club && user ? (
          <SetupCard clubId={club.id} clubName={club.name} userId={user.id} sport={club.sport} />
        ) : null}
        {blockOrder.map((key) => (
          <View key={key}>{renderBlock(key)}</View>
        ))}
        {activeClubId ? <MyStatsCards clubId={activeClubId} sport={club?.sport} /> : null}
      </View>
    </ScrollView>
  );
}
