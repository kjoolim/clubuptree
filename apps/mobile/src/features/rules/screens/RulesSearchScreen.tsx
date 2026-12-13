/**
 * SCR-411 규칙 검색 (FLOW-07, FR-D02, T-061)
 * 목업: docs/design/mockups/png/Rules.png · source/Rules.dc.html
 */
import { useQuery } from "@tanstack/react-query";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Badge } from "../../../ui/Badge";
import { Banner } from "../../../ui/Banner";
import { Card } from "../../../ui/Card";
import { Chip } from "../../../ui/Chip";
import { EmptyState } from "../../../ui/EmptyState";
import { LineIcon } from "../../../ui/LineIcon";
import { ScreenHeader } from "../../../ui/ScreenHeader";
import { SearchField } from "../../../ui/SearchField";
import { SectionLabel } from "../../../ui/SectionLabel";
import { Skeleton } from "../../../ui/Skeleton";
import { useTheme } from "../../../ui/theme";
import { fontFamily } from "../../../ui/tokens";
import { useClubStore } from "../../club/clubStore";
import { searchRules, type RuleSearchHit, type RuleSport } from "../api";
import { loadRecentSearches, pushRecentSearch } from "../recentSearches";
import {
  countBySource,
  detailHref,
  filterHits,
  POPULAR_QUERIES,
  prepareSynonymHint,
  type RuleFilter,
} from "../rulesView";

function sportLabelKey(sport: RuleSport): string {
  if (sport === "golf") return "club.create.sportGolf";
  if (sport === "badminton") return "club.create.sportBadminton";
  return "club.create.sportJokgu";
}

function sourceLine(sport: RuleSport, hit: RuleSearchHit, editionLabel: string): string {
  const edition = hit.edition ? editionLabel : "";
  return [edition, hit.ref_code].filter(Boolean).join(" · ");
}

export function RulesSearchScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ q?: string }>();
  const { activeClubId, clubs } = useClubStore();
  const club = clubs.find((c) => c.id === activeClubId);
  const sport = (club?.sport ?? "golf") as RuleSport;
  const isAdmin = club?.role === "owner" || club?.role === "admin";

  const initialQ = typeof params.q === "string" ? params.q : "";
  const [query, setQuery] = useState(initialQ);
  const [debounced, setDebounced] = useState(initialQ.trim());
  const [filter, setFilter] = useState<RuleFilter>("all");
  const [recent, setRecent] = useState<string[]>([]);

  useEffect(() => {
    const handle = setTimeout(() => setDebounced(query.trim()), 250);
    return () => clearTimeout(handle);
  }, [query]);

  useEffect(() => {
    if (!activeClubId) return;
    void loadRecentSearches(activeClubId).then(setRecent);
  }, [activeClubId]);

  const searchQuery = useQuery({
    queryKey: ["club", activeClubId, "rules", "search", debounced, sport],
    queryFn: () => searchRules({ clubId: activeClubId!, query: debounced, sport }),
    enabled: Boolean(activeClubId && debounced.length > 0),
  });

  useEffect(() => {
    if (!activeClubId || !debounced || !searchQuery.isSuccess) return;
    void pushRecentSearch(activeClubId, debounced).then(setRecent);
  }, [activeClubId, debounced, searchQuery.isSuccess, searchQuery.dataUpdatedAt]);

  const hits = searchQuery.data ?? [];
  const counts = countBySource(hits);
  const visible = filterHits(hits, filter);
  const hint = useMemo(() => prepareSynonymHint(debounced, sport), [debounced, sport]);

  function goBack() {
    if (router.canGoBack()) router.back();
    else router.replace("/(tabs)/club" as Href);
  }

  function openHit(hit: RuleSearchHit) {
    router.push(detailHref(hit.id, hit.source) as Href);
  }

  if (!club || !activeClubId) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.colors.bg, paddingTop: insets.top }}>
        <ScreenHeader
          title={t("rules.search.title")}
          leading={{ kind: "back", label: t("rules.search.back"), onPress: goBack }}
        />
        <View style={{ padding: theme.space[4] }}>
          <Banner tone="warning" message={t("rules.search.needClub")} />
        </View>
      </View>
    );
  }

  const subtitle = `${club.name} · ${t(sportLabelKey(sport))}`;
  const popular = POPULAR_QUERIES[sport];
  const searching = debounced.length > 0;
  const canonicalLabel = hint
    ? t(`rules.canonical.${hint.canonical}`, { defaultValue: hint.canonical })
    : "";

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg, paddingTop: insets.top }}>
      <ScreenHeader
        title={t("rules.search.title")}
        subtitle={subtitle}
        leading={{ kind: "back", label: t("rules.search.back"), onPress: goBack }}
        trailing={
          isAdmin
            ? {
                label: t("rules.search.addLocal"),
                onPress: () => router.push("/rules/local/edit" as Href),
              }
            : undefined
        }
      />

      <View
        style={{
          paddingHorizontal: theme.space[4],
          paddingBottom: theme.space[3],
          backgroundColor: theme.colors.surface,
          borderBottomWidth: 1,
          borderBottomColor: theme.colors.line,
          gap: theme.space[2],
        }}
      >
        <SearchField
          value={query}
          onChangeText={setQuery}
          accessibilityLabel={t("rules.search.fieldLabel")}
          clearLabel={t("rules.search.clear")}
          placeholder={t("rules.search.placeholder")}
        />
        {hint ? (
          <Text
            accessibilityRole="text"
            accessibilityLabel={t("rules.synonymHint", {
              q: hint.raw,
              canonical: canonicalLabel,
            })}
            style={{ ...theme.text.caption, color: theme.colors.inkMuted }}
          >
            {t("rules.synonymHintLead", { q: hint.raw })}
            <Text style={{ fontFamily: fontFamily.bold, color: theme.colors.ink }}>
              {canonicalLabel}
            </Text>
            {t("rules.synonymHintTrail")}
          </Text>
        ) : null}
        {searching ? (
          <View
            accessibilityRole="tablist"
            style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.space[2] }}
          >
            {(
              [
                ["all", counts.all],
                ["local", counts.local],
                ["official", counts.official],
              ] as const
            ).map(([key, count]) => {
              const selected = filter === key;
              const label = t(`rules.filter.${key}`, { count });
              return (
                <Pressable
                  key={key}
                  accessibilityRole="tab"
                  accessibilityLabel={label}
                  accessibilityState={{ selected }}
                  onPress={() => setFilter(key)}
                  style={{
                    minHeight: theme.size.touchMin - theme.space[1],
                    paddingHorizontal: theme.space[4],
                    justifyContent: "center",
                    borderRadius: theme.radius.pill,
                    borderWidth: selected ? 0 : 1.5,
                    borderColor: theme.colors.lineStrong,
                    backgroundColor: selected ? theme.colors.ink : theme.colors.surface,
                  }}
                >
                  <Text
                    style={{
                      ...theme.text.label,
                      color: selected ? theme.colors.surface : theme.colors.ink,
                    }}
                  >
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}
      </View>

      <ScrollView
        contentContainerStyle={{
          padding: theme.space[4],
          paddingBottom: theme.space[8] + insets.bottom,
          gap: theme.space[3],
        }}
      >
        {searchQuery.isError ? <Banner tone="danger" message={t("rules.search.error")} /> : null}

        {!searching ? (
          <>
            <SectionLabel>{t("rules.search.popular")}</SectionLabel>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.space[2] }}>
              {popular.map((term) => (
                <Chip key={term} label={term} onPress={() => setQuery(term)} />
              ))}
            </View>
            {recent.length > 0 ? (
              <>
                <SectionLabel>{t("rules.search.recent")}</SectionLabel>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.space[2] }}>
                  {recent.map((term) => (
                    <Chip key={term} label={term} onPress={() => setQuery(term)} />
                  ))}
                </View>
              </>
            ) : null}
          </>
        ) : null}

        {searching && searchQuery.isLoading ? (
          <View style={{ gap: theme.space[2] }}>
            <Skeleton height={88} accessibilityLabel={t("rules.search.loading")} />
            <Skeleton height={72} accessibilityLabel={t("rules.search.loading")} />
          </View>
        ) : null}

        {searching && !searchQuery.isLoading && visible.length === 0 && !searchQuery.isError ? (
          isAdmin ? (
            <EmptyState
              message={t("rules.search.empty")}
              actionLabel={t("rules.search.addLocal")}
              onAction={() => router.push("/rules/local/edit" as Href)}
            />
          ) : (
            <Text
              accessibilityRole="text"
              accessibilityLabel={t("rules.search.empty")}
              style={{ ...theme.text.body, color: theme.colors.inkMuted, textAlign: "center" }}
            >
              {t("rules.search.empty")}
            </Text>
          )
        ) : null}

        {visible.map((hit, index) => (
          <RuleHitCard
            key={`${hit.source}-${hit.id}`}
            hit={hit}
            sport={sport}
            emphasized={index === 0 && hit.source === "local"}
            onPress={() => openHit(hit)}
          />
        ))}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("rules.search.bylawsSoon")}
          accessibilityState={{ disabled: true }}
          disabled
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: theme.space[3],
            minHeight: theme.size.touchMin,
            paddingHorizontal: theme.space[1],
            opacity: 0.55,
          }}
        >
          <LineIcon name="document" color={theme.colors.brandText} />
          <Text style={{ ...theme.text.label, color: theme.colors.brandText }}>
            {t("rules.search.bylawsSoon")}
          </Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

function RuleHitCard({
  hit,
  sport,
  emphasized,
  onPress,
}: {
  hit: RuleSearchHit;
  sport: RuleSport;
  emphasized?: boolean;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const isLocal = hit.source === "local";
  const editionLabel =
    sport === "jokgu"
      ? t("rules.source.jokguEdition", { edition: hit.edition ?? "" })
      : t("rules.source.golfEdition", { edition: hit.edition ?? "" });
  const meta = sourceLine(sport, hit, editionLabel);

  return (
    <Pressable accessibilityRole="button" accessibilityLabel={hit.title} onPress={onPress}>
      <Card emphasized={emphasized}>
        <View style={{ gap: theme.space[2] }}>
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              gap: theme.space[1] + 2,
              alignItems: "center",
            }}
          >
            <Badge
              label={isLocal ? t("rules.badge.local") : t("rules.badge.official")}
              variant={isLocal ? "brand-soft" : "neutral"}
            />
            {isLocal && hit.overrides_official ? (
              <Badge label={t("rules.badge.overrides")} variant="warning-soft" />
            ) : null}
            {!isLocal && meta ? (
              <Text style={{ ...theme.text.tabLabel, color: theme.colors.inkMuted }}>{meta}</Text>
            ) : null}
          </View>
          <Text style={{ ...theme.text.bodyStrong, color: theme.colors.ink }}>{hit.title}</Text>
          {hit.snippet ? (
            <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }} numberOfLines={4}>
              {hit.snippet}
            </Text>
          ) : null}
          {!isLocal ? (
            <Text style={{ ...theme.text.label, color: theme.colors.brandText }}>
              {t("rules.openOriginal")}
            </Text>
          ) : null}
        </View>
      </Card>
    </Pressable>
  );
}
