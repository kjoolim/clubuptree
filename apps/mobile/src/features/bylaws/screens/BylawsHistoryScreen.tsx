import { type Href } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";

import { compareBylawArticles } from "@clubuptree/core";

import { Badge } from "../../../ui/Badge";
import { Banner } from "../../../ui/Banner";
import { Card } from "../../../ui/Card";
import { ListRow } from "../../../ui/ListRow";
import { ScrollScreen } from "../../../ui/ScrollScreen";
import { SectionLabel } from "../../../ui/SectionLabel";
import { useTheme } from "../../../ui/theme";
import { useClubStore } from "../../club/clubStore";
import { getClubBylaw, listBylawVersions, type BylawVersionListItem } from "../api";

function statusVariant(status: BylawVersionListItem["status"]): "brand-soft" | "neutral" | "warning-soft" {
  if (status === "active") return "brand-soft";
  if (status === "draft") return "warning-soft";
  return "neutral";
}

export function BylawsHistoryScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { activeClubId } = useClubStore();
  const [error, setError] = useState(false);
  const [rows, setRows] = useState<BylawVersionListItem[]>([]);
  const [fromId, setFromId] = useState<string | null>(null);
  const [toId, setToId] = useState<string | null>(null);
  const [diff, setDiff] = useState<ReturnType<typeof compareBylawArticles> | null>(null);

  const reload = useCallback(async () => {
    if (!activeClubId) return;
    const list = await listBylawVersions(activeClubId);
    setRows(list);
    const active = list.find((v) => v.status === "active");
    const prev = list.find((v) => v.id !== active?.id);
    setToId(active?.id ?? list[0]?.id ?? null);
    setFromId(prev?.id ?? null);
  }, [activeClubId]);

  useEffect(() => {
    void reload().catch(() => setError(true));
  }, [reload]);

  const kindLabel = useMemo(
    () => ({
      added: t("bylaws.history.added"),
      removed: t("bylaws.history.removed"),
      changed: t("bylaws.history.changed"),
      unchanged: t("bylaws.history.unchanged"),
    }),
    [t],
  );

  async function runCompare() {
    if (!activeClubId || !fromId || !toId) return;
    const [from, to] = await Promise.all([
      getClubBylaw(activeClubId, fromId),
      getClubBylaw(activeClubId, toId),
    ]);
    setDiff(compareBylawArticles(from.articles, to.articles));
  }

  return (
    <ScrollScreen title={t("bylaws.history.title")} backLabel={t("me.back")} fallbackHref={"/bylaws" as Href}>
      {error ? <Banner tone="danger" message={t("bylaws.history.error")} /> : null}
      {rows.length === 0 && !error ? (
        <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>{t("bylaws.history.empty")}</Text>
      ) : (
        <View style={{ gap: theme.space[2] }}>
          {rows.map((v, i) => (
            <ListRow
              key={v.id}
              title={t("bylaws.history.open", { n: v.version_no })}
              subtitle={v.reason ?? t(`bylaws.history.status.${v.status}`)}
              value={t(`bylaws.history.status.${v.status}`)}
              last={i === rows.length - 1}
              onPress={() => setToId(v.id)}
            />
          ))}
        </View>
      )}

      {rows.length >= 2 ? (
        <View style={{ gap: theme.space[3] }}>
          <SectionLabel>{t("bylaws.history.compare")}</SectionLabel>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.space[2] }}>
            {rows.map((v) => (
              <Pressable
                key={`from-${v.id}`}
                accessibilityRole="button"
                accessibilityState={{ selected: fromId === v.id }}
                accessibilityLabel={`${t("bylaws.history.from")} ${v.version_no}`}
                onPress={() => setFromId(v.id)}
                style={{ minHeight: theme.size.touchMin, justifyContent: "center" }}
              >
                <Badge
                  label={`${t("bylaws.history.from")} ${v.version_no}`}
                  variant={fromId === v.id ? "brand-soft" : statusVariant(v.status)}
                />
              </Pressable>
            ))}
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.space[2] }}>
            {rows.map((v) => (
              <Pressable
                key={`to-${v.id}`}
                accessibilityRole="button"
                accessibilityState={{ selected: toId === v.id }}
                accessibilityLabel={`${t("bylaws.history.to")} ${v.version_no}`}
                onPress={() => setToId(v.id)}
                style={{ minHeight: theme.size.touchMin, justifyContent: "center" }}
              >
                <Badge
                  label={`${t("bylaws.history.to")} ${v.version_no}`}
                  variant={toId === v.id ? "brand-soft" : statusVariant(v.status)}
                />
              </Pressable>
            ))}
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("bylaws.history.compare")}
            onPress={() => void runCompare().catch(() => setError(true))}
            style={{
              minHeight: theme.size.touchMin,
              justifyContent: "center",
              backgroundColor: theme.colors.brand,
              borderRadius: theme.radius.md,
              alignItems: "center",
            }}
          >
            <Text style={{ ...theme.text.label, color: theme.colors.onBrand }}>
              {t("bylaws.history.compare")}
            </Text>
          </Pressable>
        </View>
      ) : null}

      {diff
        ? diff
            .filter((d) => d.kind !== "unchanged")
            .map((d) => (
              <Card key={`${d.kind}-${d.number}`}>
                <Text style={{ ...theme.text.label, color: theme.colors.brandText }}>{kindLabel[d.kind]}</Text>
                <Text style={{ ...theme.text.heading, color: theme.colors.ink }}>
                  {d.number} {d.after?.title ?? d.before?.title}
                </Text>
                {d.kind === "changed" ? (
                  <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
                    {d.before?.body} → {d.after?.body}
                  </Text>
                ) : (
                  <Text style={{ ...theme.text.body, color: theme.colors.ink }}>
                    {d.after?.body ?? d.before?.body}
                  </Text>
                )}
              </Card>
            ))
        : null}
    </ScrollScreen>
  );
}
