/**
 * 회칙 개정 동의 (FR-F04, T-065). 가입 동의는 SCR-008.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { type Href } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Text } from "react-native";

import { useAuth } from "../../../lib/auth/AuthContext";
import { Banner } from "../../../ui/Banner";
import { BottomActionBar } from "../../../ui/BottomActionBar";
import { Card } from "../../../ui/Card";
import { ScrollScreen } from "../../../ui/ScrollScreen";
import { SectionLabel } from "../../../ui/SectionLabel";
import { Skeleton } from "../../../ui/Skeleton";
import { useTheme } from "../../../ui/theme";
import { listClubMembers } from "../../club/membersApi";
import { useClubStore } from "../../club/clubStore";
import { getClubBylaw } from "../api";
import { consentBylaw, listBylawConsents } from "../voteApi";
import { consentRate, hasConsented } from "../voteView";

export function BylawConsentScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { activeClubId, clubs } = useClubStore();
  const club = clubs.find((c) => c.id === activeClubId);
  const isAdmin = club?.role === "owner" || club?.role === "admin";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  const bylawQuery = useQuery({
    queryKey: ["club", activeClubId, "bylaws", "active"],
    queryFn: () => getClubBylaw(activeClubId!),
    enabled: Boolean(activeClubId),
  });
  const versionId = bylawQuery.data?.version?.id ?? null;
  const consentsQuery = useQuery({
    queryKey: ["club", activeClubId, "bylaws", "consents", versionId],
    queryFn: () => listBylawConsents(activeClubId!, versionId!),
    enabled: Boolean(activeClubId && versionId),
  });
  const membersQuery = useQuery({
    queryKey: ["club", activeClubId, "members"],
    queryFn: () => listClubMembers(activeClubId!),
    enabled: Boolean(activeClubId) && isAdmin,
  });

  const consents = consentsQuery.data ?? [];
  const acked = hasConsented(consents, user?.id ?? null, versionId);
  const rate = consentRate(consents, membersQuery.data?.length ?? 0);

  async function onConsent() {
    if (!versionId) return;
    setBusy(true);
    setError(false);
    try {
      await consentBylaw(versionId);
      await queryClient.invalidateQueries({
        queryKey: ["club", activeClubId, "bylaws", "consents", versionId],
      });
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollScreen
      title={t("bylaws.consent.title")}
      backLabel={t("bylaws.back")}
      fallbackHref={"/club" as Href}
      footer={
        versionId && !acked ? (
          <BottomActionBar
            actions={[
              {
                label: t("bylaws.consent.submit"),
                onPress: () => void onConsent(),
                variant: "primary",
                disabled: busy,
              },
            ]}
          />
        ) : undefined
      }
    >
      {bylawQuery.isError ? <Banner tone="danger" message={t("bylaws.consent.error")} /> : null}
      {error ? <Banner tone="danger" message={t("bylaws.consent.submitError")} /> : null}
      {bylawQuery.isLoading ? (
        <Skeleton height={88} accessibilityLabel={t("bylaws.consent.loading")} />
      ) : null}
      {!bylawQuery.isLoading && !versionId ? (
        <Text
          accessibilityRole="text"
          accessibilityLabel={t("bylaws.consent.empty")}
          style={{ ...theme.text.body, color: theme.colors.inkMuted }}
        >
          {t("bylaws.consent.empty")}
        </Text>
      ) : null}

      {acked ? (
        <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
          {t("bylaws.consent.done")}
        </Text>
      ) : null}

      {isAdmin && versionId ? (
        <Card>
          <SectionLabel>{t("bylaws.consent.rateTitle")}</SectionLabel>
          <Text
            accessibilityRole="text"
            accessibilityLabel={t("bylaws.consent.rate", rate)}
            style={{ ...theme.text.bodyStrong, color: theme.colors.ink }}
          >
            {t("bylaws.consent.rate", rate)}
          </Text>
        </Card>
      ) : null}

      <SectionLabel>{t("bylaws.consent.body")}</SectionLabel>
      {(bylawQuery.data?.articles ?? []).map((a) => (
        <Card key={`${a.number}-${a.title}`}>
          <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
            {[a.chapter, a.number].filter(Boolean).join(" · ")}
          </Text>
          <Text style={{ ...theme.text.bodyStrong, color: theme.colors.ink }}>{a.title}</Text>
          <Text style={{ ...theme.text.body, color: theme.colors.ink, marginTop: theme.space[1] }}>
            {a.body}
          </Text>
        </Card>
      ))}
    </ScrollScreen>
  );
}
