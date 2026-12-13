/**
 * SCR-418 발의: 마감·의결 기준 (FLOW-09, FR-F05, T-065)
 */
import { useQuery } from "@tanstack/react-query";
import { router, type Href } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";

import { Banner } from "../../../ui/Banner";
import { BottomActionBar } from "../../../ui/BottomActionBar";
import { Card } from "../../../ui/Card";
import { Chip } from "../../../ui/Chip";
import { ScrollScreen } from "../../../ui/ScrollScreen";
import { SectionLabel } from "../../../ui/SectionLabel";
import { Skeleton } from "../../../ui/Skeleton";
import { useTheme } from "../../../ui/theme";
import { useClubStore } from "../../club/clubStore";
import { listBylawVersions } from "../api";
import { listBylawVotes, openBylawVote } from "../voteApi";
import { closesAtIso } from "../voteView";

const DAYS = [3, 7] as const;
const PASS = [50, 60, 67] as const;
const QUORUM = [0, 30, 50] as const;

export function BylawVoteOpenScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { activeClubId, clubs } = useClubStore();
  const club = clubs.find((c) => c.id === activeClubId);
  const isAdmin = club?.role === "owner" || club?.role === "admin";
  const [days, setDays] = useState<(typeof DAYS)[number]>(7);
  const [pass, setPass] = useState<(typeof PASS)[number]>(50);
  const [quorum, setQuorum] = useState<(typeof QUORUM)[number]>(0);
  const [versionId, setVersionId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  const versionsQuery = useQuery({
    queryKey: ["club", activeClubId, "bylaws", "versions"],
    queryFn: () => listBylawVersions(activeClubId!),
    enabled: Boolean(activeClubId),
  });
  const votesQuery = useQuery({
    queryKey: ["club", activeClubId, "bylaws", "votes"],
    queryFn: () => listBylawVotes(activeClubId!),
    enabled: Boolean(activeClubId),
  });

  const drafts = (versionsQuery.data ?? []).filter(
    (v) => v.status === "draft" || v.status === "proposed",
  );
  const openVote = (votesQuery.data ?? []).find((v) => v.status === "open");
  const picked = versionId ?? drafts[0]?.id ?? null;

  async function onOpen() {
    if (!picked) return;
    setBusy(true);
    setError(false);
    try {
      const id = await openBylawVote({
        versionId: picked,
        closesAt: closesAtIso(days, Date.now()),
        passRatio: pass / 100,
        quorumRatio: quorum / 100,
      });
      router.replace(`/bylaws/vote/${id}` as Href);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  if (!isAdmin) {
    return (
      <ScrollScreen
        title={t("bylaws.vote.openTitle")}
        backLabel={t("bylaws.back")}
        fallbackHref={"/club/settings" as Href}
      >
        <Banner tone="warning" message={t("bylaws.vote.forbidden")} />
      </ScrollScreen>
    );
  }

  return (
    <ScrollScreen
      title={t("bylaws.vote.openTitle")}
      backLabel={t("bylaws.back")}
      fallbackHref={"/club/settings" as Href}
      footer={
        !openVote ? (
          <BottomActionBar
            actions={[
              {
                label: t("bylaws.vote.open"),
                onPress: () => void onOpen(),
                variant: "primary",
                disabled: busy || !picked || drafts.length === 0,
              },
            ]}
          />
        ) : undefined
      }
    >
      {error ? <Banner tone="danger" message={t("bylaws.vote.openError")} /> : null}
      {versionsQuery.isError ? <Banner tone="danger" message={t("bylaws.vote.error")} /> : null}
      {openVote ? (
        <>
          <Banner tone="warning" message={t("bylaws.vote.alreadyOpen")} />
          <Chip
            label={t("bylaws.vote.seeOpen")}
            onPress={() => router.push(`/bylaws/vote/${openVote.id}` as Href)}
          />
        </>
      ) : null}

      <SectionLabel>{t("bylaws.vote.drafts")}</SectionLabel>
      {versionsQuery.isLoading ? (
        <Skeleton height={72} accessibilityLabel={t("bylaws.vote.loading")} />
      ) : null}
      {drafts.length === 0 && !versionsQuery.isLoading ? (
        <Text
          accessibilityRole="text"
          accessibilityLabel={t("bylaws.vote.noDraft")}
          style={{ ...theme.text.body, color: theme.colors.inkMuted }}
        >
          {t("bylaws.vote.noDraft")}
        </Text>
      ) : null}
      {drafts.map((v) => (
        <Card key={v.id} emphasized={picked === v.id}>
          <Chip
            label={t("bylaws.vote.draftChip", { n: v.version_no })}
            selected={picked === v.id}
            onPress={() => setVersionId(v.id)}
            accessibilityLabel={t("bylaws.vote.draftChip", { n: v.version_no })}
          />
          {v.reason ? (
            <Text
              style={{
                ...theme.text.caption,
                color: theme.colors.inkMuted,
                marginTop: theme.space[2],
              }}
            >
              {v.reason}
            </Text>
          ) : null}
        </Card>
      ))}

      <SectionLabel>{t("bylaws.vote.deadlinePick")}</SectionLabel>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.space[2] }}>
        {DAYS.map((d) => (
          <Chip
            key={d}
            label={t("bylaws.vote.days", { count: d })}
            selected={days === d}
            onPress={() => setDays(d)}
          />
        ))}
      </View>

      <SectionLabel>{t("bylaws.vote.passPick")}</SectionLabel>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.space[2] }}>
        {PASS.map((n) => (
          <Chip
            key={n}
            label={t("bylaws.vote.percent", { n })}
            selected={pass === n}
            onPress={() => setPass(n)}
          />
        ))}
      </View>

      <SectionLabel>{t("bylaws.vote.quorumPick")}</SectionLabel>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.space[2] }}>
        {QUORUM.map((n) => (
          <Chip
            key={n}
            label={n === 0 ? t("bylaws.vote.quorumNone") : t("bylaws.vote.percent", { n })}
            selected={quorum === n}
            onPress={() => setQuorum(n)}
          />
        ))}
      </View>
    </ScrollScreen>
  );
}
