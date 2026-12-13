/**
 * SCR-414 로컬 규칙 변경 이력·확인률 (FLOW-08, FR-D05, T-062)
 * 회원: 변경 비교 + [확인함]. 운영진: 이력·확인률.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";

import { useAuth } from "../../../lib/auth/AuthContext";
import { Banner } from "../../../ui/Banner";
import { BottomActionBar } from "../../../ui/BottomActionBar";
import { Card } from "../../../ui/Card";
import { ListRow } from "../../../ui/ListRow";
import { ScrollScreen } from "../../../ui/ScrollScreen";
import { SectionLabel } from "../../../ui/SectionLabel";
import { Skeleton } from "../../../ui/Skeleton";
import { useTheme } from "../../../ui/theme";
import { listClubMembers } from "../../club/membersApi";
import { useClubStore } from "../../club/clubStore";
import { ackLocalRules, listLocalRuleAcks, listLocalRuleHistory, listLocalRules } from "../api";
import { ackSummary, hasAckedSince, historyDiffs } from "../localRuleView";
import { formatRuleUpdatedDay, scopeLabelKeys } from "../rulesView";

export function LocalRuleHistoryScreen() {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const params = useLocalSearchParams<{ ruleId?: string }>();
  const { activeClubId, clubs } = useClubStore();
  const club = clubs.find((c) => c.id === activeClubId);
  const isAdmin = club?.role === "owner" || club?.role === "admin";

  const historyQuery = useQuery({
    queryKey: ["club", activeClubId, "rules", "history"],
    queryFn: () => listLocalRuleHistory(activeClubId!),
    enabled: Boolean(activeClubId),
  });
  const acksQuery = useQuery({
    queryKey: ["club", activeClubId, "rules", "acks"],
    queryFn: () => listLocalRuleAcks(activeClubId!),
    enabled: Boolean(activeClubId),
  });
  const rulesQuery = useQuery({
    queryKey: ["club", activeClubId, "rules", "local", "list"],
    queryFn: () => listLocalRules(activeClubId!, { includeInactive: true }),
    enabled: Boolean(activeClubId),
  });
  const membersQuery = useQuery({
    queryKey: ["club", activeClubId, "members"],
    queryFn: () => listClubMembers(activeClubId!),
    enabled: Boolean(activeClubId) && isAdmin,
  });

  const [ackError, setAckError] = useState(false);
  const rows = historyQuery.data ?? [];
  const ruleId = params.ruleId ?? rows[0]?.rule_id;
  const { latest, prev, diffs } = historyDiffs(rows, ruleId ?? "");
  const lastChanged = rows[0]?.changed_at ?? null;
  const rate = ackSummary(acksQuery.data ?? [], lastChanged, membersQuery.data?.length ?? 0);
  const acked = hasAckedSince(acksQuery.data ?? [], user?.id ?? null, lastChanged);

  async function onAck() {
    if (!activeClubId) return;
    setAckError(false);
    try {
      await ackLocalRules(activeClubId);
      await queryClient.invalidateQueries({ queryKey: ["club", activeClubId, "rules", "acks"] });
    } catch {
      setAckError(true);
    }
  }

  if (!club || !activeClubId) {
    return (
      <ScrollScreen
        title={t("rules.history.title")}
        backLabel={t("rules.history.back")}
        fallbackHref={"/rules" as Href}
      >
        <Banner tone="warning" message={t("rules.search.needClub")} />
      </ScrollScreen>
    );
  }

  return (
    <ScrollScreen
      title={t("rules.history.title")}
      backLabel={t("rules.history.back")}
      fallbackHref={"/rules/local/edit" as Href}
      trailing={
        isAdmin
          ? {
              label: t("rules.edit.title"),
              onPress: () => router.push("/rules/local/edit" as Href),
            }
          : undefined
      }
      footer={
        !acked ? (
          <BottomActionBar
            actions={[
              {
                label: t("rules.history.ack"),
                onPress: () => void onAck(),
                variant: "primary",
              },
            ]}
          />
        ) : undefined
      }
    >
      {historyQuery.isError || acksQuery.isError ? (
        <Banner tone="danger" message={t("rules.history.error")} />
      ) : null}
      {ackError ? <Banner tone="danger" message={t("rules.history.ackError")} /> : null}
      {historyQuery.isLoading ? (
        <Skeleton height={88} accessibilityLabel={t("rules.history.loading")} />
      ) : null}

      {isAdmin ? (
        <Card>
          <SectionLabel>{t("rules.history.rateTitle")}</SectionLabel>
          <Text
            accessibilityRole="text"
            accessibilityLabel={t("rules.history.rate", rate)}
            style={{ ...theme.text.bodyStrong, color: theme.colors.ink }}
          >
            {t("rules.history.rate", rate)}
          </Text>
        </Card>
      ) : null}

      {acked ? (
        <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
          {t("rules.history.acked")}
        </Text>
      ) : null}

      <SectionLabel>{t("rules.history.compare")}</SectionLabel>
      {!historyQuery.isLoading && !latest ? (
        <Text
          accessibilityRole="text"
          accessibilityLabel={t("rules.history.empty")}
          style={{ ...theme.text.body, color: theme.colors.inkMuted }}
        >
          {t("rules.history.empty")}
        </Text>
      ) : null}
      {latest && !prev ? (
        <Card emphasized>
          <Text style={{ ...theme.text.bodyStrong, color: theme.colors.ink }}>{latest.title}</Text>
          <Text style={{ ...theme.text.body, color: theme.colors.ink, marginTop: theme.space[2] }}>
            {latest.body}
          </Text>
        </Card>
      ) : null}
      {prev
        ? diffs.map((d) => (
            <Card key={d.field}>
              <Text style={{ ...theme.text.label, color: theme.colors.ink }}>
                {t(`rules.history.field.${d.field}`)}
              </Text>
              <View style={{ gap: theme.space[1], marginTop: theme.space[2] }}>
                <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
                  {t("rules.compare.before")}
                  {": "}
                  {formatDiffValue(d.field, d.before, (key) => t(key))}
                </Text>
                <Text style={{ ...theme.text.body, color: theme.colors.ink }}>
                  {t("rules.compare.after")}
                  {": "}
                  {formatDiffValue(d.field, d.after, (key) => t(key))}
                </Text>
              </View>
            </Card>
          ))
        : null}

      {isAdmin ? (
        <>
          <SectionLabel>{t("rules.edit.history")}</SectionLabel>
          {rows.map((row, i) => (
            <ListRow
              key={`${row.rule_id}-${row.version}`}
              title={row.rule_title || t("rules.history.title")}
              subtitle={t("rules.history.whoWhen", {
                who: row.changer_name ?? t("rules.detail.unknownEditor"),
                when: formatRuleUpdatedDay(row.changed_at, i18n.language),
              })}
              value={formatRuleUpdatedDay(row.changed_at, i18n.language)}
              onPress={() => router.push(`/rules/local/history?ruleId=${row.rule_id}` as Href)}
              accessibilityLabel={row.rule_title}
              last={i === rows.length - 1}
            />
          ))}
        </>
      ) : null}

      {params.ruleId
        ? rulesQuery.data
            ?.filter((r) => r.id === params.ruleId)
            .map((r) => (
              <Text key={r.id} style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
                {t("rules.detail.scopeLine", {
                  scope: scopeLabelKeys(r.scope)
                    .map((k) => t(k))
                    .join(" · "),
                  updated: formatRuleUpdatedDay(r.updated_at, i18n.language),
                  who: r.updater_name ?? t("rules.detail.unknownEditor"),
                })}
              </Text>
            ))
        : null}
    </ScrollScreen>
  );
}

function formatDiffValue(field: string, raw: string, translate: (key: string) => string): string {
  if (!raw) return translate("rules.history.added");
  if (field === "scope") {
    return raw
      .split(",")
      .filter(Boolean)
      .map((s) => translate(`rules.scope.${s}`))
      .join(" · ");
  }
  if (field === "is_active") {
    return raw === "true" ? translate("rules.edit.active") : translate("rules.edit.inactive");
  }
  return raw;
}
