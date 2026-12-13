/**
 * SCR-502 내 프로필 — 레벨 링·XP·대표 배지·클럽별 기록 (T-053, FR-C01·C02).
 * 전용 목업 없음. 리프레시: 주인공 카드 1개, 브랜드 주행동 [배지 고르기] 1개, 브라스는 레벨·XP·배지.
 */
import { useQuery } from "@tanstack/react-query";
import { Redirect, useRouter, type Href } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useAuth } from "../../../lib/auth/AuthContext";
import { Badge } from "../../../ui/Badge";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { LevelAvatar } from "../../../ui/LevelAvatar";
import { ProgressBar } from "../../../ui/ProgressBar";
import { ScreenHeader } from "../../../ui/ScreenHeader";
import { SectionLabel } from "../../../ui/SectionLabel";
import { Skeleton } from "../../../ui/Skeleton";
import { useTheme } from "../../../ui/theme";
import { tabularNums } from "../../../ui/tokens";
import { useClubStore } from "../../club/clubStore";
import { selectActiveClub } from "../../club/selectActiveClub";
import { getMyGrowth, growthQueryKey, xpProgress, type GrowthClub } from "../growthApi";

export function ProfileScreen() {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { ready, session, user, profile } = useAuth();
  const { activeClubId } = useClubStore();
  const [pickedId, setPickedId] = useState<string | null>(null);

  const growthQuery = useQuery({
    queryKey: growthQueryKey(user?.id),
    queryFn: getMyGrowth,
    enabled: Boolean(user?.id),
  });

  if (ready && !session) return <Redirect href={"/login" as Href} />;

  const clubs = growthQuery.data ?? [];
  const heroId = pickedId ?? activeClubId ?? clubs[0]?.club_id ?? null;
  const hero = clubs.find((club) => club.club_id === heroId) ?? clubs[0] ?? null;
  const format = (value: number) => new Intl.NumberFormat(i18n.language).format(value);

  function goBack() {
    if (router.canGoBack()) router.back();
    else router.replace("/me" as Href);
  }

  async function openBadges(club: GrowthClub) {
    if (user?.id) {
      try {
        await selectActiveClub(user.id, club.club_id);
      } catch {
        useClubStore.getState().setActiveClubId(club.club_id);
      }
    }
    router.push("/me/badges" as Href);
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg, paddingTop: insets.top }}>
      <ScreenHeader
        title={t("me.growth.title")}
        leading={{ kind: "back", label: t("me.back"), onPress: goBack }}
      />
      <ScrollView
        contentContainerStyle={{
          padding: theme.space[4],
          paddingBottom: theme.space[8] + insets.bottom,
          gap: theme.space[4],
        }}
      >
        {growthQuery.isLoading ? (
          <View style={{ gap: theme.space[3] }}>
            <Skeleton height={theme.space[8] * 3} />
            <Skeleton height={theme.space[8]} />
          </View>
        ) : growthQuery.isError ? (
          <View style={{ gap: theme.space[3] }}>
            <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
              {t("me.growth.loadError")}
            </Text>
            <Button label={t("me.growth.retry")} onPress={() => void growthQuery.refetch()} />
          </View>
        ) : clubs.length === 0 || !hero ? (
          <View style={{ gap: theme.space[3] }}>
            <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
              {t("me.growth.empty")}
            </Text>
            <Button label={t("me.clubs.emptyCta")} onPress={() => router.push("/start" as Href)} />
          </View>
        ) : (
          <ProfileBody
            hero={hero}
            clubs={clubs}
            nickname={profile?.nickname ?? ""}
            format={format}
            onPick={setPickedId}
            onBadges={() => void openBadges(hero)}
          />
        )}
      </ScrollView>
    </View>
  );
}

function ProfileBody({
  hero,
  clubs,
  nickname,
  format,
  onPick,
  onBadges,
}: {
  hero: GrowthClub;
  clubs: GrowthClub[];
  nickname: string;
  format: (value: number) => string;
  onPick: (clubId: string) => void;
  onBadges: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { ratio, remain } = xpProgress(hero.xp, hero.xp_floor, hero.xp_next);
  const initial = (nickname || t("topBar.profileInitial")).slice(0, 1);
  const featured = hero.badges.filter((badge) => badge.featured);
  const xpText = t("me.growth.xp", { xp: format(hero.xp) });
  const nextText =
    remain == null ? t("me.growth.xpMax") : t("me.growth.xpNext", { remain: format(remain) });
  const sportName = t(`rank.sport.${hero.sport}`, { defaultValue: hero.sport });

  return (
    <View style={{ gap: theme.space[4] }}>
      <Card
        emphasized
        accessibilityLabel={t("me.growth.heroA11y", { name: hero.name, level: hero.level })}
      >
        <View style={{ alignItems: "center", gap: theme.space[3] }}>
          <LevelAvatar
            label={initial}
            level={hero.level}
            progress={ratio}
            size="lg"
            badgeLabel={t("me.profile.level", { level: hero.level })}
            accessibilityLabel={t("me.growth.levelA11y", {
              name: nickname || initial,
              level: hero.level,
            })}
          />
          <Text style={{ ...theme.text.heading, color: theme.colors.ink }}>{nickname}</Text>
          <Text style={{ ...theme.text.title, color: theme.colors.accent, ...tabularNums }}>
            {t("me.growth.level", { level: hero.level })}
          </Text>
          <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
            {hero.name} · {sportName}
          </Text>
          <Text style={{ ...theme.text.bodyStrong, color: theme.colors.accent, ...tabularNums }}>
            {xpText}
          </Text>
          <View style={{ alignSelf: "stretch", gap: theme.space[2] }}>
            <ProgressBar
              value={ratio}
              tone="accent"
              accessibilityLabel={t("me.growth.xpProgress", {
                level: hero.level,
                xp: format(hero.xp),
                next: nextText,
              })}
            />
            <Text
              style={{ ...theme.text.caption, color: theme.colors.inkMuted, textAlign: "center" }}
            >
              {nextText}
            </Text>
          </View>
        </View>
      </Card>

      <View style={{ gap: theme.space[2] }}>
        <SectionLabel>{t("me.growth.badges")}</SectionLabel>
        <Card>
          {featured.length > 0 ? (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.space[2] }}>
              {featured.map((badge) => (
                <Badge key={badge.id} label={t(badge.name_key)} variant="level" />
              ))}
            </View>
          ) : (
            <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
              {hero.badges.length > 0
                ? t("me.growth.badgesPick", { count: hero.badges.length })
                : t("me.growth.badgesEmpty")}
            </Text>
          )}
        </Card>
      </View>

      <View style={{ gap: theme.space[2] }}>
        <SectionLabel>{t("me.growth.records")}</SectionLabel>
        <Card>
          {clubs.map((club, index) => {
            const selected = club.club_id === hero.club_id;
            const label = t("me.growth.clubA11y", {
              name: club.name,
              level: club.level,
              attendance: club.records.attendance,
              games: club.records.games,
              wins: club.records.wins,
            });
            return (
              <Pressable
                key={club.club_id}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                accessibilityLabel={label}
                onPress={() => onPick(club.club_id)}
                style={{
                  minHeight: theme.size.touchMin,
                  paddingVertical: theme.space[3],
                  gap: theme.space[1],
                  borderBottomWidth: index === clubs.length - 1 ? 0 : 1,
                  borderBottomColor: theme.colors.lineSoft,
                  backgroundColor: selected ? theme.colors.surfaceAlt : theme.colors.surface,
                }}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: theme.space[2] }}>
                  <Text style={{ ...theme.text.bodyStrong, color: theme.colors.ink, flex: 1 }}>
                    {club.name}
                  </Text>
                  <Badge label={t("me.profile.level", { level: club.level })} variant="level" />
                </View>
                <Text
                  style={{ ...theme.text.caption, color: theme.colors.inkMuted, ...tabularNums }}
                >
                  {t("me.growth.recordLine", {
                    attendance: club.records.attendance,
                    games: club.records.games,
                    wins: club.records.wins,
                  })}
                </Text>
              </Pressable>
            );
          })}
        </Card>
      </View>

      <Button label={t("me.growth.seeBadges")} size="lg" onPress={onBadges} />
    </View>
  );
}
