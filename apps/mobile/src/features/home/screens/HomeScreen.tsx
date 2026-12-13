import { router, type Href } from "expo-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, Text } from "react-native";

import { Button } from "../../../ui/Button";
import { ListRow } from "../../../ui/ListRow";
import { useTheme } from "../../../ui/theme";
import { fontFamily } from "../../../ui/tokens";
import { useClubStore } from "../../club/clubStore";
import { listPinnedNotices } from "../../notices/api";
import { getLeaderboard, type LeaderboardRow } from "../../rank/api";
import { useAuth } from "../../../lib/auth/AuthContext";
import { NextEventCard } from "../components/NextEventCard";
import { SetupCard } from "../components/SetupCard";

type Pinned = Awaited<ReturnType<typeof listPinnedNotices>>[number];

/** SCR-101 클럽 홈 — setup(SCR-101a, T-007b) · next_event(T-021b) · pinned_notice(T-023) · ranking_top3(T-036) 블록. 전체 블록 편집은 T-066 */
export function HomeScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { activeClubId, clubs } = useClubStore();
  const { user } = useAuth();
  const club = clubs.find((c) => c.id === activeClubId);
  const role = club?.role;
  const isAdmin = role === "owner" || role === "admin";
  const [pinned, setPinned] = useState<Pinned[]>([]);
  const [top3, setTop3] = useState<LeaderboardRow[]>([]);

  useEffect(() => {
    if (!activeClubId) {
      setPinned([]);
      setTop3([]);
      return;
    }
    void listPinnedNotices(activeClubId)
      .then(setPinned)
      .catch(() => setPinned([]));
    void getLeaderboard(activeClubId, { limit: 10 })
      .then((rows) => setTop3(rows.filter((r) => !r.provisional).slice(0, 3)))
      .catch(() => setTop3([]));
  }, [activeClubId]);

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.colors.bg }}
      contentContainerStyle={{ padding: theme.space[4], gap: theme.space[3] }}
    >
      {isAdmin && club && user ? (
        <SetupCard clubId={club.id} clubName={club.name} userId={user.id} sport={club.sport} />
      ) : null}
      {activeClubId ? <NextEventCard clubId={activeClubId} isAdmin={isAdmin} /> : null}
      {/* 02_IA §5: pinned_notice는 빈 상태면 블록째 숨긴다 */}
      {pinned.length > 0 ? (
        <>
          <Text
            accessibilityRole="header"
            style={{
              fontFamily: fontFamily.bold,
              fontSize: theme.text.title.fontSize,
              color: theme.colors.ink,
            }}
          >
            {t("homeBlock.pinned_notice")}
          </Text>
          {pinned.map((item) => (
            <ListRow
              key={item.id}
              title={item.title}
              subtitle={t("notices.list.readCount", { count: item.read_count })}
              onPress={() => router.push(`/notice/${item.id}` as Href)}
              accessibilityLabel={item.title}
            />
          ))}
          <Button
            label={t("notices.list.title")}
            onPress={() => router.push("/notices" as Href)}
            variant="secondary"
            accessibilityLabel={t("notices.list.title")}
          />
        </>
      ) : null}

      <Text
        accessibilityRole="header"
        style={{
          fontFamily: fontFamily.bold,
          fontSize: theme.text.title.fontSize,
          color: theme.colors.ink,
          marginTop: theme.space[2],
        }}
      >
        {t("homeBlock.ranking_top3")}
      </Text>
      {top3.length === 0 ? (
        <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>
          {t("homeBlock.ranking_top3_empty")}
        </Text>
      ) : (
        top3.map((row) => (
          <ListRow
            key={row.user.id}
            title={`${row.rank ?? "–"}  ${row.user.nickname ?? ""}`}
            value={String(Math.round(row.value))}
            onPress={() => router.push(`/rank/member/${row.user.id}` as Href)}
            accessibilityLabel={row.user.nickname ?? row.user.id}
          />
        ))
      )}
      <Button
        label={t("tabs.rank")}
        onPress={() => router.push("/(tabs)/rank" as Href)}
        variant="secondary"
        accessibilityLabel={t("tabs.rank")}
      />
    </ScrollView>
  );
}
