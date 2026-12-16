import { router, useFocusEffect, type Href } from "expo-router";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, Text, View } from "react-native";

import { useAuth } from "../../../lib/auth/AuthContext";
import { Banner } from "../../../ui/Banner";
import { MenuRow, MenuSection } from "../../../ui/MenuList";
import { useTheme } from "../../../ui/theme";
import { useClubStore } from "../clubStore";
import { getClubMenuSummary, type ClubMenuSummary } from "../menuApi";

type Tile = { key: string; href?: Href };

/** 모임 타일 8개 (목업 ClubMenu). href가 없으면 아직 없는 화면 → '준비 중' */
const TILES: Tile[][] = [
  [
    { key: "events", href: "/events" },
    { key: "notices", href: "/notices" },
    { key: "members", href: "/club/members" },
    { key: "album", href: "/albums" },
  ],
  [
    { key: "rules", href: "/rules" },
    { key: "bylaws", href: "/bylaws" },
    { key: "awards", href: "/awards/history" },
    { key: "dues", href: "/dues" },
  ],
];

/** SCR-401 클럽 메뉴 — 목업 ClubMenu (T-007b ①, FR-A01~A03·A10·A14) */
export function ClubScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { user } = useAuth();
  const { activeClubId, clubs } = useClubStore();
  const club = clubs.find((c) => c.id === activeClubId);
  const isAdmin = club?.role === "owner" || club?.role === "admin";
  const [summary, setSummary] = useState<ClubMenuSummary | null>(null);
  const [error, setError] = useState(false);

  useFocusEffect(
    useCallback(() => {
      if (!activeClubId) return;
      let alive = true;
      setError(false);
      getClubMenuSummary(activeClubId, user?.id ?? null, isAdmin)
        .then((next) => {
          if (alive) setSummary(next);
        })
        .catch(() => {
          if (alive) setError(true);
        });
      return () => {
        alive = false;
      };
    }, [activeClubId, user?.id, isAdmin]),
  );

  if (!club || !activeClubId) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.colors.bg, padding: theme.space[4] }}>
        <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
          {t("screens.club.empty")}
        </Text>
      </View>
    );
  }

  const go = (href: Href) => () => router.push(href);
  const soon = t("club.menu.soon");
  const meta = [
    t(
      club.sport === "golf"
        ? "club.create.sportGolf"
        : club.sport === "badminton"
          ? "club.create.sportBadminton"
          : "club.create.sportJokgu",
    ),
    summary ? t("club.menu.memberCount", { count: summary.memberCount }) : null,
    t(`me.clubs.role.${club.role}`),
  ]
    .filter(Boolean)
    .join(" · ");
  const inviteHref =
    `/club/invites?clubId=${activeClubId}&clubName=${encodeURIComponent(club.name)}` +
    `&memberCount=${summary?.memberCount ?? 0}`;

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.colors.bg }}
      contentContainerStyle={{ padding: theme.space[4], gap: theme.space[4] }}
    >
      {error ? <Banner tone="danger" message={t("club.menu.error")} /> : null}

      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: theme.space[3],
          padding: theme.space[4],
          borderRadius: theme.radius.lg,
          backgroundColor: theme.colors.surface,
          ...theme.shadow.card,
        }}
      >
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={{
            width: theme.size.buttonLg,
            height: theme.size.buttonLg,
            borderRadius: theme.radius.md,
            backgroundColor: summary?.themeColor ?? theme.colors.brand,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text style={{ ...theme.text.heading, color: theme.colors.onBrand }}>
            {club.name.slice(0, 1)}
          </Text>
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text
            accessibilityRole="header"
            numberOfLines={1}
            style={{ ...theme.text.heading, color: theme.colors.ink }}
          >
            {club.name}
          </Text>
          <Text numberOfLines={1} style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
            {meta}
          </Text>
        </View>
        {summary?.canInvite ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("club.menu.invite")}
            onPress={go(inviteHref as Href)}
            style={{
              minHeight: theme.size.touchMin,
              justifyContent: "center",
              paddingHorizontal: theme.space[2],
            }}
          >
            <Text style={{ ...theme.text.label, color: theme.colors.brandText }}>
              {t("club.menu.inviteLink")}
            </Text>
          </Pressable>
        ) : null}
      </View>

      <View style={{ gap: theme.space[2] }}>
        <Text
          accessibilityRole="header"
          style={{
            ...theme.text.caption,
            fontFamily: theme.text.label.fontFamily,
            color: theme.colors.inkMuted,
          }}
        >
          {t("club.menu.gathering")}
        </Text>
        <View role="group" aria-label={t("club.menu.gathering")} style={{ gap: theme.space[2] }}>
          {TILES.map((row) => (
            <View key={row[0]!.key} style={{ flexDirection: "row", gap: theme.space[2] }}>
              {row.map((tile) => {
                const label = t(`club.menu.tiles.${tile.key}`);
                return (
                  <Pressable
                    key={tile.key}
                    accessibilityRole="button"
                    accessibilityLabel={tile.href ? label : `${label}, ${soon}`}
                    accessibilityState={{ disabled: !tile.href }}
                    disabled={!tile.href}
                    onPress={tile.href ? go(tile.href) : undefined}
                    style={{
                      flex: 1,
                      minHeight: theme.size.touchMin,
                      alignItems: "center",
                      gap: theme.space[1],
                      paddingVertical: theme.space[3],
                      paddingHorizontal: theme.space[1],
                      borderRadius: theme.radius.lg,
                      backgroundColor: theme.colors.surface,
                      ...theme.shadow.card,
                    }}
                  >
                    <View
                      accessibilityElementsHidden
                      importantForAccessibility="no-hide-descendants"
                      style={{
                        width: theme.size.avatarMd,
                        height: theme.size.avatarMd,
                        borderRadius: theme.radius.md,
                        backgroundColor: tile.href
                          ? theme.colors.brandSoft
                          : theme.colors.surfaceAlt,
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Text
                        style={{
                          ...theme.text.label,
                          color: tile.href ? theme.colors.brandText : theme.colors.inkMuted,
                        }}
                      >
                        {t(`club.menu.tileMarks.${tile.key}`)}
                      </Text>
                    </View>
                    <Text
                      numberOfLines={theme.textScale > 1 ? 2 : 1}
                      style={{
                        ...theme.text.caption,
                        fontFamily: theme.text.label.fontFamily,
                        textAlign: "center",
                        color: tile.href ? theme.colors.ink : theme.colors.inkMuted,
                      }}
                    >
                      {label}
                    </Text>
                    {tile.href ? null : (
                      <Text style={{ ...theme.text.tabLabel, color: theme.colors.inkMuted }}>
                        {soon}
                      </Text>
                    )}
                  </Pressable>
                );
              })}
            </View>
          ))}
        </View>
      </View>

      {isAdmin ? (
        <MenuSection title={t("club.menu.admin")}>
          <MenuRow
            title={t("club.menu.manageMembers")}
            count={summary?.pendingCount}
            accessibilityLabel={
              summary?.pendingCount
                ? t("club.menu.manageMembersPending", { count: summary.pendingCount })
                : t("club.menu.manageMembers")
            }
            onPress={go("/club/members/manage")}
          />
          <MenuRow title={t("club.menu.roster")} onPress={go("/club/roster")} />
          {club.sport === "golf" ? (
            <MenuRow
              title={t("club.menu.courseSetup")}
              onPress={go(`/club/course-setup?clubId=${activeClubId}` as Href)}
            />
          ) : null}
          <MenuRow title={t("club.menu.duesLedger")} onPress={go("/dues")} />
          <MenuRow title={t("club.menu.sponsorships")} onPress={go("/sponsorships")} />
          <MenuRow title={t("club.menu.settings")} onPress={go("/club/settings")} last />
        </MenuSection>
      ) : null}

      <MenuSection title={t("club.menu.me")}>
        <MenuRow
          title={t("club.menu.displayName")}
          value={summary?.myName ?? undefined}
          onPress={go("/club/display-name")}
        />
        <MenuRow title={t("club.menu.switchClub")} onPress={go("/club/switch")} />
        <MenuRow title={t("club.menu.leave")} onPress={go("/club/membership")} muted last />
      </MenuSection>
    </ScrollView>
  );
}
