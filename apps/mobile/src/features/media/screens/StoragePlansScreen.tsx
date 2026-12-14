import type { Href } from "expo-router";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";

import { Banner } from "../../../ui/Banner";
import { ScrollScreen } from "../../../ui/ScrollScreen";
import { useTheme } from "../../../ui/theme";
import { fontFamily } from "../../../ui/tokens";

/**
 * SCR-422 [플랜 보기] — 결제(T-074) 전 안내. Brass 금지, primary CTA 없음.
 */
export function StoragePlansScreen() {
  const { t } = useTranslation();
  const theme = useTheme();

  return (
    <ScrollScreen
      title={t("storage.plansTitle")}
      backLabel={t("me.back")}
      fallbackHref={"/storage" as Href}
      contentContainerStyle={{ gap: theme.space[3] }}
    >
      <Banner tone="info" message={t("storage.plansSoon")} />
      {(["free", "plus", "pro"] as const).map((code) => (
        <View
          key={code}
          style={{
            backgroundColor: theme.colors.surface,
            borderRadius: theme.radius.lg,
            padding: theme.space[4],
            gap: theme.space[1],
            ...theme.shadow.card,
          }}
        >
          <Text
            style={{
              ...theme.text.bodyStrong,
              fontFamily: fontFamily.semibold,
              color: theme.colors.ink,
            }}
          >
            {t(`storage.plans.${code}`)}
          </Text>
          <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
            {t(`storage.planDesc.${code}`)}
          </Text>
        </View>
      ))}
    </ScrollScreen>
  );
}
