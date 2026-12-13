import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";

import { InfoIcon } from "../../../ui/InfoIcon";
import { ProgressBar } from "../../../ui/ProgressBar";
import { useTheme } from "../../../ui/theme";
import { fontFamily } from "../../../ui/tokens";
import type { StorageUsage } from "../api";
import { formatBytes, usagePercent } from "../format";

type Props = {
  usage: StorageUsage;
  onPlans?: () => void;
};

/**
 * 운영진 전용 용량 배너 (IMPLEMENTATION_GUIDE §5.9).
 * Brass(accent) 금지 — warning 토큰만 (레벨/시상/1위 외).
 */
export function StorageQuotaBanner({ usage, onPlans }: Props) {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const pct = usagePercent(usage.used_bytes, usage.reserved_bytes, usage.quota_bytes);
  const message = t("storage.banner", { pct });
  const detail = t("storage.bannerDetail", {
    used: formatBytes(usage.used_bytes + usage.reserved_bytes, i18n.language),
    quota: formatBytes(usage.quota_bytes, i18n.language),
  });

  const Container = onPlans ? Pressable : View;
  return (
    <Container
      {...(onPlans
        ? {
            accessibilityRole: "button" as const,
            accessibilityLabel: `${message}. ${detail}`,
            onPress: onPlans,
          }
        : {
            accessible: true,
            accessibilityRole: "summary" as const,
            accessibilityLabel: `${message}. ${detail}`,
          })}
      style={{
        backgroundColor: theme.colors.surface,
        borderRadius: theme.radius.lg,
        paddingVertical: theme.space[3],
        paddingHorizontal: theme.space[4],
        gap: theme.space[2],
        ...theme.shadow.card,
      }}
    >
      <View
        style={{
          flexDirection: "row",
          justifyContent: "space-between",
          alignItems: "center",
          gap: theme.space[2],
        }}
      >
        <View
          style={{
            flex: 1,
            flexDirection: "row",
            alignItems: "center",
            gap: theme.space[2],
          }}
        >
          <InfoIcon color={theme.colors.warning} />
          <Text
            style={{
              ...theme.text.label,
              fontFamily: fontFamily.semibold,
              color: theme.colors.warning,
              flexShrink: 1,
            }}
          >
            {message}
          </Text>
        </View>
        {onPlans ? (
          <Text
            style={{
              ...theme.text.label,
              fontFamily: fontFamily.semibold,
              color: theme.colors.brandText,
            }}
          >
            {t("storage.viewPlans")}
          </Text>
        ) : null}
      </View>
      <ProgressBar
        value={pct / 100}
        tone={pct >= 80 ? "warning" : "brand"}
        accessibilityLabel={message}
      />
      <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>{detail}</Text>
    </Container>
  );
}
