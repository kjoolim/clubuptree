import { router, type Href } from "expo-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";

import { useAuth } from "../../../lib/auth/AuthContext";
import { useTheme } from "../../../ui/theme";
import { fontFamily, tabularNums } from "../../../ui/tokens";
import {
  getLeaderboard,
  getMemberStats,
  type LeaderboardMetric,
  type LeaderboardRow,
} from "../../rank/api";
import { formatDelta, formatScore, type DeltaTone } from "../../rank/rankView";

type Props = {
  clubId: string;
  sport: "golf" | "jokgu" | "badminton" | undefined;
};

type StatsView = {
  leftLabel: string;
  leftValue: string;
  leftMeta?: { text: string; tone: DeltaTone };
  leftHref: Href;
  leftA11y: string;
  rightLabel: string;
  rightValue: string;
  rightMeta?: string;
  rightHref: Href;
  rightA11y: string;
};

/**
 * SCR-101 내 기록 2칸 — 리프레시 Main (T-211)
 * 골프: 핸디·베스트 / 족구·배드민턴: 실력 점수·승률
 * 탭하면 개인 기록 또는 최근 경기 상세로 (CLU-173)
 */
export function MyStatsCards({ clubId, sport }: Props) {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const { user } = useAuth();
  const [view, setView] = useState<StatsView | null>(null);
  const locale = i18n.language ?? "ko";

  useEffect(() => {
    if (!user?.id || !sport) {
      setView(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const metric: LeaderboardMetric =
          sport === "golf"
            ? "handicap_field"
            : sport === "badminton"
              ? "bm_doubles"
              : "elo";
        const [board, stats] = await Promise.all([
          getLeaderboard(clubId, { metric, limit: 100 }),
          getMemberStats(
            clubId,
            user.id,
            sport === "golf" ? "golf" : "jokgu",
            metric,
          ),
        ]);
        if (cancelled) return;
        const mine: LeaderboardRow | undefined = board.find((r) => r.user.id === user.id);
        const recordHref = `/rank/member/${user.id}` as Href;
        const recentGolfId = stats.stats.recent_rounds?.[0]?.match_id;
        const recentJokguId =
          typeof stats.recent?.[0]?.id === "string" ? (stats.recent[0].id as string) : null;
        const recentMatchHref = (recentGolfId ?? recentJokguId)
          ? (`/match/${recentGolfId ?? recentJokguId}` as Href)
          : recordHref;

        if (sport === "golf") {
          const delta =
            mine != null ? formatDelta(mine.delta_30d, metric, locale) : undefined;
          const best = stats.stats.best_gross;
          const recent = stats.stats.recent_rounds?.[0];
          const month =
            recent?.played_at != null
              ? t("home.myStats.month", {
                  month: new Date(recent.played_at).getUTCMonth() + 1,
                })
              : undefined;
          setView({
            leftLabel: t("home.myStats.handicap"),
            leftValue: mine != null ? formatScore(mine.value, metric, locale) : "—",
            leftMeta: delta,
            leftHref: recordHref,
            leftA11y: t("home.myStats.openRecord"),
            rightLabel: t("home.myStats.best"),
            rightValue: best != null ? String(best) : "—",
            rightMeta: month,
            rightHref: recentMatchHref,
            rightA11y: recentGolfId
              ? t("home.myStats.openRecentMatch")
              : t("home.myStats.openRecord"),
          });
        } else {
          const delta =
            mine != null ? formatDelta(mine.delta_30d, metric, locale) : undefined;
          const rate = Math.round((stats.stats.win_rate ?? 0) * 100);
          setView({
            leftLabel: t("home.myStats.rating"),
            leftValue: mine != null ? formatScore(mine.value, metric, locale) : "—",
            leftMeta: delta,
            leftHref: recordHref,
            leftA11y: t("home.myStats.openRecord"),
            rightLabel: t("home.myStats.winRate"),
            rightValue: mine != null || stats.stats.games > 0 ? `${rate}%` : "—",
            rightMeta: t("home.myStats.games", { count: stats.stats.games }),
            rightHref: recentMatchHref,
            rightA11y: recentJokguId
              ? t("home.myStats.openRecentMatch")
              : t("home.myStats.openRecord"),
          });
        }
      } catch {
        if (!cancelled) setView(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [clubId, sport, user?.id, t, locale]);

  if (!view) return null;

  const metaToneColor = (tone?: DeltaTone) =>
    tone === "success"
      ? theme.colors.success
      : tone === "warning"
        ? theme.colors.warning
        : theme.colors.inkMuted;

  const cell = (
    label: string,
    value: string,
    a11y: string,
    href: Href,
    meta?: { text: string; tone?: DeltaTone } | string,
  ) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y}
      onPress={() => router.push(href)}
      style={{
        flex: 1,
        backgroundColor: theme.colors.surface,
        borderWidth: 1,
        borderColor: theme.colors.line,
        borderRadius: theme.radius.card - 2,
        paddingVertical: theme.space[3],
        paddingHorizontal: theme.space[3] + 2,
        minHeight: theme.size.touchMin,
      }}
    >
      <Text style={{ ...theme.text.tabLabel, color: theme.colors.inkMuted }}>{label}</Text>
      <Text
        style={{
          fontFamily: fontFamily.bold,
          fontSize: Math.round(22 * theme.textScale),
          lineHeight: Math.round(28 * theme.textScale),
          color: theme.colors.ink,
          marginTop: 2,
          ...tabularNums,
        }}
      >
        {value}
        {typeof meta === "string" && meta ? (
          <Text
            style={{
              fontFamily: fontFamily.regular,
              fontSize: Math.round(12 * theme.textScale),
              color: theme.colors.inkMuted,
              fontWeight: "500",
            }}
          >
            {` ${meta}`}
          </Text>
        ) : null}
        {meta && typeof meta === "object" ? (
          <Text
            style={{
              fontFamily: fontFamily.semibold,
              fontSize: Math.round(12 * theme.textScale),
              color: metaToneColor(meta.tone),
              ...tabularNums,
            }}
          >
            {` ${meta.text}`}
          </Text>
        ) : null}
      </Text>
    </Pressable>
  );

  return (
    <View
      accessibilityLabel={t("home.myStats.label")}
      style={{ flexDirection: "row", gap: theme.space[2] + 2 }}
    >
      {cell(view.leftLabel, view.leftValue, view.leftA11y, view.leftHref, view.leftMeta)}
      {cell(view.rightLabel, view.rightValue, view.rightA11y, view.rightHref, view.rightMeta)}
    </View>
  );
}
