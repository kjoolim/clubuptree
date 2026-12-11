import { useRouter, type Href } from "expo-router";
import { Pressable, Text, View } from "react-native";

import { useClubStore } from "../features/club/clubStore";
import { t } from "../lib/i18n";
import { LevelAvatar } from "./LevelAvatar";
import { LineIcon } from "./LineIcon";
import { useTheme } from "./theme";

type Props = {
  notificationCount?: number;
  level?: number;
  clubColor?: string;
  profileLabel?: string;
};

/** 상단 공통 바 — 목업 Main (클럽 전환 · 알림 · LevelAvatar). IMPLEMENTATION_GUIDE §5.1 */
export function TopBar({
  notificationCount = 0,
  level = 1,
  clubColor,
  profileLabel = "나",
}: Props) {
  const theme = useTheme();
  const router = useRouter();
  const { activeClubId, clubs } = useClubStore();
  const activeClub = clubs.find((c) => c.id === activeClubId);
  const clubLabel = activeClub?.name?.trim() || t("topBar.clubPlaceholder");
  const barBg = clubColor ?? theme.colors.surface;
  const onBar = clubColor ? theme.colors.onBrand : theme.colors.ink;
  const notifLabel =
    notificationCount > 0
      ? t("topBar.notificationsCount", { count: notificationCount })
      : t("topBar.notifications");
  const a11yProfile = t("topBar.profileLevel", { level });

  return (
    <View
      style={{
        minHeight: theme.size.touchMin,
        paddingHorizontal: theme.space[4],
        paddingVertical: theme.space[1],
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        backgroundColor: barBg,
        borderBottomWidth: clubColor ? 0 : 1,
        borderBottomColor: theme.colors.line,
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("topBar.clubSwitch")}
        onPress={() => router.push("/club/switch" as Href)}
        style={{
          minHeight: theme.size.touchMin,
          flexDirection: "row",
          alignItems: "center",
          gap: theme.space[1],
          paddingRight: theme.space[3],
          maxWidth: "58%",
        }}
      >
        <Text numberOfLines={1} style={{ ...theme.text.bodyStrong, color: onBar, flexShrink: 1 }}>
          {clubLabel}
        </Text>
        <LineIcon name="chevronDown" color={onBar} size={theme.space[4] + theme.space[1]} />
      </Pressable>

      <View style={{ flexDirection: "row", alignItems: "center", gap: theme.space[1] }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={notifLabel}
          onPress={() => router.push("/notifications" as Href)}
          style={{
            minWidth: theme.size.touchMin,
            minHeight: theme.size.touchMin,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <LineIcon name="bell" color={onBar} />
          {notificationCount > 0 ? (
            <View
              style={{
                position: "absolute",
                top: theme.space[2],
                right: theme.space[2],
                width: theme.space[2],
                height: theme.space[2],
                borderRadius: theme.radius.pill,
                backgroundColor: theme.colors.accent,
              }}
            />
          ) : null}
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={a11yProfile}
          onPress={() => router.push("/me" as Href)}
          style={{
            minWidth: theme.size.touchMin,
            minHeight: theme.size.touchMin,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <LevelAvatar label={profileLabel} level={level} accessibilityLabel={a11yProfile} />
        </Pressable>
      </View>
    </View>
  );
}
