import { router, type Href } from "expo-router";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";

import { Badge } from "../../../ui/Badge";
import { useTheme } from "../../../ui/theme";

type Pinned = {
  id: string;
  title: string;
  read_count: number;
};

/** SCR-101 고정 공지 — 리프레시 브라스 배지 카드 (T-211) */
export function PinnedNoticeCard({ item }: { item: Pinned }) {
  const { t } = useTranslation();
  const theme = useTheme();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={item.title}
      onPress={() => router.push(`/notice/${item.id}` as Href)}
      style={{
        backgroundColor: theme.colors.surface,
        borderWidth: 1,
        borderColor: theme.colors.line,
        borderRadius: theme.radius.card,
        paddingVertical: theme.space[3] + 2,
        paddingHorizontal: theme.space[4],
        flexDirection: "row",
        gap: theme.space[3],
        alignItems: "flex-start",
      }}
    >
      <View style={{ marginTop: 2 }}>
        <Badge label={t("notices.list.title")} variant="accent-outline" />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text
          numberOfLines={theme.textScale > 1 ? 3 : 2}
          style={{
            ...theme.text.label,
            fontSize: Math.round(15 * theme.textScale),
            lineHeight: Math.round(22 * theme.textScale),
            color: theme.colors.ink,
          }}
        >
          {item.title}
        </Text>
        <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
          {t("notices.list.readCount", { count: item.read_count })}
        </Text>
      </View>
    </Pressable>
  );
}
