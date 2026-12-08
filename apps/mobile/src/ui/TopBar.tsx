import { Pressable, Text, View } from "react-native";

import { t } from "../lib/i18n";
import { useTheme } from "./theme";

type Props = {
  notificationCount?: number;
  level?: number;
  clubColor?: string;
};

/** 상단 공통 바 — 목업 Main (클럽 전환 · 알림 · 프로필). IMPLEMENTATION_GUIDE §1·§5.1 */
export function TopBar({ notificationCount = 0, level = 1, clubColor }: Props) {
  const theme = useTheme();
  const barBg = clubColor ?? theme.colors.surface;
  const onBar = clubColor ? theme.colors.onBrand : theme.colors.ink;
  const onBarMuted = clubColor ? "rgba(255,255,255,0.85)" : theme.colors.inkMuted;
  const notifLabel =
    notificationCount > 0
      ? t("topBar.notificationsCount").replace("{{count}}", String(notificationCount))
      : t("topBar.notifications");
  const profileLabel = t("topBar.profileLevel").replace("{{level}}", String(level));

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
        style={{
          minHeight: theme.size.touchMin,
          flexDirection: "row",
          alignItems: "center",
          gap: theme.space[1],
          paddingRight: theme.space[3],
        }}
      >
        <Text style={{ ...theme.text.bodyStrong, color: onBar }}>{t("topBar.clubPlaceholder")}</Text>
        <Text style={{ ...theme.text.caption, color: onBarMuted }}>▾</Text>
      </Pressable>

      <View style={{ flexDirection: "row", alignItems: "center", gap: theme.space[1] }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={notifLabel}
          style={{
            minWidth: theme.size.touchMin,
            minHeight: theme.size.touchMin,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text style={{ fontSize: 20, color: onBar }}>◎</Text>
          {notificationCount > 0 ? (
            <View
              style={{
                position: "absolute",
                top: theme.space[2],
                right: theme.space[2],
                width: 8,
                height: 8,
                borderRadius: theme.radius.pill,
                backgroundColor: theme.colors.accent,
              }}
            />
          ) : null}
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={profileLabel}
          style={{
            minWidth: theme.size.touchMin,
            minHeight: theme.size.touchMin,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <View
            style={{
              width: theme.size.avatarMd + 8,
              height: theme.size.avatarMd + 8,
              borderRadius: theme.radius.pill,
              borderWidth: 2,
              borderColor: theme.colors.accent,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <View
              style={{
                width: theme.size.avatarMd,
                height: theme.size.avatarMd,
                borderRadius: theme.radius.pill,
                backgroundColor: clubColor ? "rgba(255,255,255,0.25)" : theme.colors.brandSoft,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text
                style={{
                  ...theme.text.caption,
                  color: clubColor ? theme.colors.onBrand : theme.colors.brandText,
                }}
              >
                {t("topBar.profileInitial")}
              </Text>
            </View>
          </View>
        </Pressable>
      </View>
    </View>
  );
}

