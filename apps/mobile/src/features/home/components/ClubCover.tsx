import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";

import { useTheme } from "../../../ui/theme";
import { fontFamily } from "../../../ui/tokens";
import type { ClubCoverInfo } from "../api";

type Props = {
  info: ClubCoverInfo;
  isAdmin?: boolean;
  onEdit?: () => void;
};

/** SCR-101 클럽 색 커버 — 엠블럼·창단·회원·레벨·소개 (FR-E01, IMPLEMENTATION_GUIDE §5.1) */
export function ClubCover({ info, isAdmin, onEdit }: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const founded = info.founded_on ? info.founded_on.slice(0, 4) : null;
  const meta = [
    founded ? t("home.cover.founded", { year: founded }) : null,
    t("home.cover.members", { count: info.memberCount }),
    t("home.cover.level", { level: info.club_level }),
  ]
    .filter(Boolean)
    .join(" · ");
  const letter = info.name.trim().slice(0, 1) || "?";

  return (
    <View
      accessibilityLabel={t("home.cover.label", { name: info.name })}
      style={{
        backgroundColor: info.theme_color,
        paddingHorizontal: theme.space[4],
        paddingTop: theme.space[1],
        paddingBottom: theme.space[8] + theme.space[2],
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: theme.space[3] }}>
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={{
            width: theme.size.buttonLg,
            height: theme.size.buttonLg,
            borderRadius: theme.radius.pill,
            backgroundColor: theme.colors.onBrand,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text
            style={{
              ...theme.text.title,
              fontFamily: fontFamily.bold,
              color: info.theme_color,
            }}
          >
            {letter}
          </Text>
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text
            style={{
              ...theme.text.caption,
              color: theme.colors.onBrand,
              opacity: 0.9,
            }}
          >
            {meta}
          </Text>
          {info.intro ? (
            <Text
              numberOfLines={2}
              style={{
                ...theme.text.caption,
                color: theme.colors.onBrand,
                opacity: 0.9,
              }}
            >
              {info.intro}
            </Text>
          ) : null}
        </View>
        {isAdmin && onEdit ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("home.edit")}
            onPress={onEdit}
            style={{
              minHeight: theme.size.touchMin,
              minWidth: theme.size.touchMin,
              justifyContent: "center",
              paddingHorizontal: theme.space[2],
            }}
          >
            <Text
              style={{
                ...theme.text.label,
                fontFamily: fontFamily.semibold,
                color: theme.colors.onBrand,
              }}
            >
              {t("home.edit")}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}
