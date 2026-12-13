import { router, type Href } from "expo-router";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";

import { Card } from "../../../ui/Card";
import { SectionLabel } from "../../../ui/SectionLabel";
import { useTheme } from "../../../ui/theme";
import { fontFamily } from "../../../ui/tokens";

/** SCR-101 gallery — 앨범 전(T-072)에는 빈 상태 CTA (02_IA §5) */
export function GalleryCard() {
  const { t } = useTranslation();
  const theme = useTheme();

  return (
    <Card accessibilityLabel={t("homeBlock.gallery")}>
      <View style={{ gap: theme.space[2] }}>
        <SectionLabel tone="strong" accessibilityLabel={t("homeBlock.gallery")}>
          {t("homeBlock.gallery")}
        </SectionLabel>
        <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
          {t("homeBlock.gallery_empty")}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("homeBlock.gallery_upload")}
          onPress={() => router.push("/album" as Href)}
          style={{
            minHeight: theme.size.touchMin,
            justifyContent: "center",
          }}
        >
          <Text
            style={{
              ...theme.text.label,
              fontFamily: fontFamily.semibold,
              color: theme.colors.brandText,
            }}
          >
            {t("homeBlock.gallery_upload")}
          </Text>
        </Pressable>
      </View>
    </Card>
  );
}
