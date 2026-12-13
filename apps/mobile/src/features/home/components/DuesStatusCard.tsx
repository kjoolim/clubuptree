import { router, type Href } from "expo-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";

import { Card } from "../../../ui/Card";
import { ProgressBar } from "../../../ui/ProgressBar";
import { SectionLabel } from "../../../ui/SectionLabel";
import { useTheme } from "../../../ui/theme";
import { fontFamily } from "../../../ui/tokens";
import { listClubDues } from "../../dues/api";

type Props = { clubId: string };

/** SCR-101 dues_status — 운영진만, 납부율. 없으면 숨김 (02_IA §5) */
export function DuesStatusCard({ clubId }: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const [pct, setPct] = useState<number | null>(null);
  const [title, setTitle] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void listClubDues(clubId)
      .then((rows) => {
        if (cancelled) return;
        const latest = rows[0];
        if (!latest || !latest.member_count || latest.member_count < 1) {
          setPct(null);
          setTitle(null);
          return;
        }
        const paid = latest.paid_count ?? 0;
        setTitle(latest.title);
        setPct(Math.round((paid / latest.member_count) * 100));
      })
      .catch(() => {
        if (!cancelled) {
          setPct(null);
          setTitle(null);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [clubId]);

  if (pct == null || title == null) return null;

  return (
    <Card accessibilityLabel={t("homeBlock.dues_status")}>
      <View style={{ gap: theme.space[2] }}>
        <SectionLabel tone="strong" accessibilityLabel={t("homeBlock.dues_status")}>
          {t("homeBlock.dues_status")}
        </SectionLabel>
        <Text style={{ ...theme.text.body, color: theme.colors.ink }} numberOfLines={1}>
          {title}
        </Text>
        <Text
          style={{
            ...theme.text.label,
            fontFamily: fontFamily.semibold,
            color: theme.colors.ink,
          }}
        >
          {t("homeBlock.dues_status_rate", { pct })}
        </Text>
        <ProgressBar value={pct / 100} accessibilityLabel={t("homeBlock.dues_status_rate", { pct })} />
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={t("homeBlock.dues_status_open")}
          onPress={() => router.push("/dues" as Href)}
          style={{ minHeight: theme.size.touchMin, justifyContent: "center" }}
        >
          <Text
            style={{
              ...theme.text.label,
              fontFamily: fontFamily.semibold,
              color: theme.colors.brandText,
            }}
          >
            {t("homeBlock.dues_status_open")}
          </Text>
        </Pressable>
      </View>
    </Card>
  );
}
