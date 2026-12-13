import { router, useLocalSearchParams, type Href } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, TextInput, View } from "react-native";

import { getSiteUrl, getWebSiteUrl } from "../../../lib/env";
import { printHtml } from "../../../lib/platform/printBylaw";
import { shareText } from "../../../lib/platform/shareImage";
import { Banner } from "../../../ui/Banner";
import { BottomActionBar } from "../../../ui/BottomActionBar";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { EmptyState } from "../../../ui/EmptyState";
import { ScrollScreen } from "../../../ui/ScrollScreen";
import { SectionLabel } from "../../../ui/SectionLabel";
import { useTheme } from "../../../ui/theme";
import { useClubStore } from "../../club/clubStore";
import { getClubBylaw, type BylawArticle } from "../api";
import {
  bylawPdfHtml,
  bylawShareText,
  bylawShareUrl,
  filterArticles,
  groupByChapter,
} from "../bylawView";

export function BylawsViewScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { article: deepArticle } = useLocalSearchParams<{ article?: string }>();
  const { activeClubId, clubs } = useClubStore();
  const club = clubs.find((c) => c.id === activeClubId);
  const isAdmin = club?.role === "owner" || club?.role === "admin";
  const [error, setError] = useState(false);
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [payload, setPayload] = useState<Awaited<ReturnType<typeof getClubBylaw>> | null>(null);

  const reload = useCallback(async () => {
    if (!activeClubId) return;
    setPayload(await getClubBylaw(activeClubId));
  }, [activeClubId]);

  useEffect(() => {
    void reload().catch(() => setError(true));
  }, [reload]);

  const articles = payload?.articles ?? [];
  const shown = useMemo(() => filterArticles(articles, query), [articles, query]);
  const groups = useMemo(() => groupByChapter(shown), [shown]);

  async function shareArticle(a: BylawArticle) {
    if (!activeClubId) return;
    const url = bylawShareUrl(getWebSiteUrl(), getSiteUrl(), activeClubId, a.number);
    const result = await shareText(
      `${a.number} ${a.title}`,
      bylawShareText({ clubName: club?.name ?? "", number: a.number, title: a.title, url }),
      url,
    );
    setNotice(
      result === "copied"
        ? t("bylaws.view.shareCopied")
        : result === "failed"
          ? t("bylaws.view.shareFailed")
          : null,
    );
  }

  async function exportPdf() {
    const html = bylawPdfHtml({
      clubName: club?.name ?? "",
      versionNo: payload?.version?.version_no ?? null,
      articles,
    });
    const result = await printHtml(html);
    setNotice(result === "opened" ? t("bylaws.view.pdfOpened") : t("bylaws.view.pdfFailed"));
  }

  if (!activeClubId) {
    return (
      <ScrollScreen title={t("bylaws.view.title")} backLabel={t("me.back")} fallbackHref={"/(tabs)/club" as Href}>
        <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>{t("screens.club.empty")}</Text>
      </ScrollScreen>
    );
  }

  return (
    <ScrollScreen
      title={t("bylaws.view.title")}
      backLabel={t("me.back")}
      fallbackHref={"/(tabs)/club" as Href}
      trailing={{
        label: t("bylaws.view.history"),
        onPress: () => router.push("/bylaws/history" as Href),
      }}
      footer={
        isAdmin && articles.length > 0 ? (
          <BottomActionBar
            actions={[
              {
                label: t("bylaws.view.edit"),
                onPress: () => router.push("/bylaws/edit" as Href),
                variant: "primary",
              },
            ]}
          />
        ) : undefined
      }
    >
      {error ? (
        <Banner tone="danger" message={t("bylaws.view.error")} />
      ) : null}
      {notice ? <Banner tone="info" message={notice} /> : null}

      {payload?.version ? (
        <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
          {t("bylaws.view.version", { n: payload.version.version_no })}
        </Text>
      ) : null}

      {articles.length === 0 && !error ? (
        isAdmin ? (
          <EmptyState
            message={t("bylaws.view.empty")}
            actionLabel={t("bylaws.view.emptyAction")}
            onAction={() => router.push("/bylaws/edit" as Href)}
          />
        ) : (
          <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>{t("bylaws.view.empty")}</Text>
        )
      ) : (
        <View style={{ gap: theme.space[3] }}>
          <TextInput
            accessibilityLabel={t("bylaws.view.search")}
            value={query}
            onChangeText={setQuery}
            placeholder={t("bylaws.view.search")}
            placeholderTextColor={theme.colors.inkMuted}
            style={{
              ...theme.text.body,
              color: theme.colors.ink,
              backgroundColor: theme.colors.surface,
              borderRadius: theme.radius.md,
              borderWidth: 1,
              borderColor: theme.colors.line,
              minHeight: theme.size.touchMin,
              paddingHorizontal: theme.space[3],
            }}
          />
          {query ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("bylaws.view.searchClear")}
              onPress={() => setQuery("")}
              style={{ minHeight: theme.size.touchMin, justifyContent: "center" }}
            >
              <Text style={{ ...theme.text.label, color: theme.colors.brandText }}>
                {t("bylaws.view.searchClear")}
              </Text>
            </Pressable>
          ) : null}

          <Button label={t("bylaws.view.pdf")} onPress={() => void exportPdf()} variant="secondary" />

          {shown.length === 0 ? (
            <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>{t("bylaws.view.noHits")}</Text>
          ) : (
            groups.map((g) => (
              <View key={g.chapter ?? "none"} style={{ gap: theme.space[2] }}>
                {g.chapter ? (
                  <SectionLabel uppercase={false}>{g.chapter}</SectionLabel>
                ) : null}
                {g.items.map((a) => (
                  <Card
                    key={`${a.number}-${a.ord}`}
                    accessibilityLabel={t("bylaws.view.articleA11y", {
                      number: a.number,
                      title: a.title,
                    })}
                  >
                    <View style={{ gap: theme.space[2] }}>
                      <Text
                        accessibilityRole="header"
                        style={{ ...theme.text.heading, color: theme.colors.ink }}
                      >
                        {a.number} {a.title}
                      </Text>
                      <Text style={{ ...theme.text.body, color: theme.colors.ink }}>{a.body}</Text>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t("bylaws.view.share")}
                        onPress={() => void shareArticle(a)}
                        style={{ minHeight: theme.size.touchMin, justifyContent: "center" }}
                      >
                        <Text style={{ ...theme.text.label, color: theme.colors.brandText }}>
                          {t("bylaws.view.share")}
                        </Text>
                      </Pressable>
                    </View>
                  </Card>
                ))}
              </View>
            ))
          )}
        </View>
      )}
      {deepArticle ? (
        <Text accessibilityLabel={deepArticle} style={{ height: 0, overflow: "hidden" }}>
          {deepArticle}
        </Text>
      ) : null}
    </ScrollScreen>
  );
}
