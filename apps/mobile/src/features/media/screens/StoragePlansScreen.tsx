import type { Href } from "expo-router";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";

import { activePlans } from "@clubuptree/core";

import { Banner } from "../../../ui/Banner";
import { ScrollScreen } from "../../../ui/ScrollScreen";
import { useTheme } from "../../../ui/theme";
import { fontFamily } from "../../../ui/tokens";

const PLAN_ORDER = ["free", "addon_20g", "addon_50g", "addon_100g"] as const;

/**
 * SCR-423 용량 플랜·팩 안내 — 결제(T-077·T-104) 전. Brass 금지, primary CTA 없음.
 * FR-G14: free 5GB + 클럽 용량 팩. billing_enabled=false.
 */
export function StoragePlansScreen() {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const locale = i18n.language?.startsWith("en") ? "en-US" : "ko-KR";
  const plans = activePlans()
    .slice()
    .sort((a, b) => {
      const ai = PLAN_ORDER.indexOf(a.code as (typeof PLAN_ORDER)[number]);
      const bi = PLAN_ORDER.indexOf(b.code as (typeof PLAN_ORDER)[number]);
      return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
    });

  return (
    <ScrollScreen
      title={t("storage.plansTitle")}
      backLabel={t("me.back")}
      fallbackHref={"/storage" as Href}
      contentContainerStyle={{ gap: theme.space[3] }}
    >
      <Banner tone="info" message={t("storage.plansSoon")} />
      {plans.map((plan) => (
        <View
          key={plan.code}
          accessible
          accessibilityRole="summary"
          accessibilityLabel={t(`storage.plans.${plan.code}`, {
            defaultValue: plan.code,
          })}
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
            {t(`storage.plans.${plan.code}`, { defaultValue: plan.code })}
          </Text>
          <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
            {t(`storage.planDesc.${plan.code}`, { defaultValue: "" })}
          </Text>
          {plan.kind === "addon" ? (
            <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
              {t("storage.planPrice", {
                monthly: plan.priceMinor.toLocaleString(locale),
                annual: plan.priceAnnualMinor.toLocaleString(locale),
              })}
            </Text>
          ) : null}
        </View>
      ))}
    </ScrollScreen>
  );
}
