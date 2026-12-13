/** SCR-101 rules_shortcut — 우리 클럽 규칙 바로가기 (FLOW-07 · UX-10 · T-061) */
import { router, type Href } from "expo-router";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";

import { Card } from "../../../ui/Card";
import { LineIcon } from "../../../ui/LineIcon";
import { SectionLabel } from "../../../ui/SectionLabel";
import { useTheme } from "../../../ui/theme";
import { fontFamily } from "../../../ui/tokens";

export function RulesShortcutCard() {
  const { t } = useTranslation();
  const theme = useTheme();

  return (
    <Card accessibilityLabel={t("homeBlock.rules_shortcut")}>
      <View style={{ gap: theme.space[2] }}>
        <SectionLabel tone="strong" accessibilityLabel={t("homeBlock.rules_shortcut")}>
          {t("rules.home.title")}
        </SectionLabel>
        <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
          {t("rules.home.subtitle")}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("rules.home.open")}
          onPress={() => router.push("/rules" as Href)}
          style={{
            minHeight: theme.size.touchMin,
            flexDirection: "row",
            alignItems: "center",
            gap: theme.space[2],
          }}
        >
          <LineIcon name="search" color={theme.colors.brandText} />
          <Text
            style={{
              ...theme.text.label,
              fontFamily: fontFamily.semibold,
              color: theme.colors.brandText,
            }}
          >
            {t("rules.home.open")}
          </Text>
        </Pressable>
      </View>
    </Card>
  );
}
