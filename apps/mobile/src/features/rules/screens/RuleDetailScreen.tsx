/**
 * SCR-412 규칙 상세 (FLOW-07, FR-D01, T-061)
 * 요약 · 조항 · 버전 · 원문 링크 · 관련 로컬룰
 */
import { useQuery } from "@tanstack/react-query";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { useTranslation } from "react-i18next";
import { Linking, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Badge } from "../../../ui/Badge";
import { Banner } from "../../../ui/Banner";
import { Card } from "../../../ui/Card";
import { ListRow } from "../../../ui/ListRow";
import { ScreenHeader } from "../../../ui/ScreenHeader";
import { SectionLabel } from "../../../ui/SectionLabel";
import { Skeleton } from "../../../ui/Skeleton";
import { useTheme } from "../../../ui/theme";
import { useClubStore } from "../../club/clubStore";
import { getLocalRule, getOfficialRule, listRelatedLocalRules, type RuleSource } from "../api";
import { detailHref, formatRuleUpdatedDay, officialMetaLine, scopeLabelKeys } from "../rulesView";

export function RuleDetailScreen() {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { id, source: sourceParam } = useLocalSearchParams<{ id: string; source?: string }>();
  const source: RuleSource = sourceParam === "local" ? "local" : "official";
  const { activeClubId, clubs } = useClubStore();
  const club = clubs.find((c) => c.id === activeClubId);
  const isAdmin = club?.role === "owner" || club?.role === "admin";

  const officialQuery = useQuery({
    queryKey: ["rules", "official", id],
    queryFn: () => getOfficialRule(id!),
    enabled: Boolean(id) && source === "official",
  });

  const localQuery = useQuery({
    queryKey: ["club", activeClubId, "rules", "local", id],
    queryFn: () => getLocalRule(id!, activeClubId!),
    enabled: Boolean(id && activeClubId) && source === "local",
  });

  const relatedArticleId =
    source === "local" ? localQuery.data?.related_article_id : (officialQuery.data?.id ?? null);

  const relatedQuery = useQuery({
    queryKey: ["club", activeClubId, "rules", "related", relatedArticleId],
    queryFn: () => listRelatedLocalRules(activeClubId!, relatedArticleId!),
    enabled:
      Boolean(activeClubId && relatedArticleId) &&
      (source === "official" || Boolean(localQuery.data?.related_article_id)),
  });

  function goBack() {
    if (router.canGoBack()) router.back();
    else router.replace("/rules" as Href);
  }

  const loading = source === "official" ? officialQuery.isLoading : localQuery.isLoading;
  const error = source === "official" ? officialQuery.isError : localQuery.isError;
  const missing =
    !loading && !error && (source === "official" ? !officialQuery.data : !localQuery.data);

  const title =
    source === "official"
      ? (officialQuery.data?.title ?? t("rules.detail.title"))
      : (localQuery.data?.title ?? t("rules.detail.title"));

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg, paddingTop: insets.top }}>
      <ScreenHeader
        title={title}
        leading={{ kind: "back", label: t("rules.detail.back"), onPress: goBack }}
        trailing={
          source === "local" && isAdmin && id
            ? {
                label: t("rules.detail.edit"),
                onPress: () => router.push(`/rules/local/edit?id=${id}` as Href),
              }
            : undefined
        }
      />
      <ScrollView
        contentContainerStyle={{
          padding: theme.space[4],
          paddingBottom: theme.space[8] + insets.bottom,
          gap: theme.space[4],
        }}
      >
        {loading ? (
          <View style={{ gap: theme.space[2] }}>
            <Skeleton height={24} accessibilityLabel={t("rules.detail.loading")} />
            <Skeleton height={120} accessibilityLabel={t("rules.detail.loading")} />
          </View>
        ) : null}
        {error ? <Banner tone="danger" message={t("rules.detail.error")} /> : null}
        {missing ? <Banner tone="warning" message={t("rules.detail.missing")} /> : null}

        {source === "official" && officialQuery.data ? (
          <>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.space[2] }}>
              <Badge label={t("rules.badge.official")} variant="neutral" />
            </View>
            <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
              {officialMetaLine({
                publisher: officialQuery.data.publisher,
                edition: officialQuery.data.edition,
                ref_code: officialQuery.data.ref_code,
              })}
            </Text>
            <SectionLabel>{t("rules.detail.summary")}</SectionLabel>
            <Card>
              <Text style={{ ...theme.text.body, color: theme.colors.ink }}>
                {officialQuery.data.summary}
              </Text>
            </Card>
            <ListRow title={t("rules.detail.ref")} value={officialQuery.data.ref_code} last />
            <ListRow title={t("rules.detail.edition")} value={officialQuery.data.edition} last />
            <Pressable
              accessibilityRole="link"
              accessibilityLabel={t("rules.openOriginal")}
              onPress={() => {
                const url =
                  officialQuery.data?.official_url ?? officialQuery.data?.source_official_url;
                if (url) void Linking.openURL(url);
              }}
              style={{
                minHeight: theme.size.touchMin,
                justifyContent: "center",
              }}
            >
              <Text style={{ ...theme.text.label, color: theme.colors.brandText }}>
                {t("rules.openOriginal")}
              </Text>
            </Pressable>
          </>
        ) : null}

        {source === "local" && localQuery.data ? (
          <>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.space[2] }}>
              <Badge label={t("rules.badge.local")} variant="brand-soft" />
              {localQuery.data.overrides_official ? (
                <Badge label={t("rules.badge.overrides")} variant="warning-soft" />
              ) : null}
            </View>
            <SectionLabel>{t("rules.detail.summary")}</SectionLabel>
            <Card emphasized>
              <Text style={{ ...theme.text.body, color: theme.colors.ink }}>
                {localQuery.data.body}
              </Text>
            </Card>
            <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
              {t("rules.detail.scopeLine", {
                scope: scopeLabelKeys(localQuery.data.scope)
                  .map((k) => t(k))
                  .join(" · "),
                updated: formatRuleUpdatedDay(localQuery.data.updated_at, i18n.language),
                who: localQuery.data.updater_name ?? t("rules.detail.unknownEditor"),
              })}
            </Text>
            {localQuery.data.related_article_id ? (
              <ListRow
                title={t("rules.detail.relatedOfficial")}
                subtitle={
                  localQuery.data.related_ref_code
                    ? `${localQuery.data.related_title ?? ""} · ${localQuery.data.related_ref_code}`
                    : (localQuery.data.related_title ?? undefined)
                }
                onPress={() =>
                  router.push(detailHref(localQuery.data!.related_article_id!, "official") as Href)
                }
                accessibilityLabel={t("rules.detail.relatedOfficial")}
              />
            ) : null}
          </>
        ) : null}

        {relatedQuery.data && relatedQuery.data.length > 0 ? (
          <View style={{ gap: theme.space[2] }}>
            <SectionLabel>{t("rules.detail.relatedLocal")}</SectionLabel>
            {relatedQuery.data
              .filter((r) => !(source === "local" && r.id === id))
              .map((r) => (
                <ListRow
                  key={r.id}
                  title={r.title}
                  subtitle={r.overrides_official ? t("rules.badge.overrides") : undefined}
                  onPress={() => router.push(detailHref(r.id, "local") as Href)}
                  accessibilityLabel={r.title}
                />
              ))}
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}
