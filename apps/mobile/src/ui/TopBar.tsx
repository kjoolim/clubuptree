import { Pressable, Text, View } from "react-native";

import { t } from "../lib/i18n";
import { useTheme } from "./theme";

/** 상단 공통 바 자리 — 클럽 전환·알림·프로필은 이후 티켓에서 연결 (02_IA §1.2) */
export function TopBar() {
  const theme = useTheme();

  return (
    <View
      style={{
        minHeight: theme.size.touchMin,
        paddingHorizontal: theme.space[4],
        paddingVertical: theme.space[2],
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        backgroundColor: theme.colors.surface,
        borderBottomWidth: 1,
        borderBottomColor: theme.colors.line,
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("topBar.clubPlaceholder")}
        style={{
          minHeight: theme.size.touchMin,
          justifyContent: "center",
          paddingRight: theme.space[3],
        }}
      >
        <Text style={{ ...theme.text.label, color: theme.colors.ink }}>
          {t("topBar.clubPlaceholder")}
        </Text>
      </Pressable>

      <View style={{ flexDirection: "row", alignItems: "center", gap: theme.space[2] }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("topBar.notifications")}
          style={{
            minWidth: theme.size.touchMin,
            minHeight: theme.size.touchMin,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
            {t("topBar.notifications")}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("topBar.profile")}
          style={{
            minWidth: theme.size.touchMin,
            minHeight: theme.size.touchMin,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <View
            style={{
              width: theme.size.avatarMd,
              height: theme.size.avatarMd,
              borderRadius: theme.radius.pill,
              backgroundColor: theme.colors.brandSoft,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text style={{ ...theme.text.caption, color: theme.colors.brandText }}>
              {t("topBar.profileInitial")}
            </Text>
          </View>
        </Pressable>
      </View>
    </View>
  );
}
