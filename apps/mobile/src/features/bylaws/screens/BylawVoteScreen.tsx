/**
 * SCR-418 회칙 개정 투표 (FLOW-09, FR-F05, T-065)
 * 회원: 변경 요지·찬/반(본인 표만). 운영진: 집계 RPC. 화면당 brand 주행동 1개(찬성).
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";

import { useAuth } from "../../../lib/auth/AuthContext";
import { deviceTimeZone, formatDateTimeLabel } from "../../../lib/datetime";
import { Banner } from "../../../ui/Banner";
import { BottomActionBar } from "../../../ui/BottomActionBar";
import { Card } from "../../../ui/Card";
import { ScrollScreen } from "../../../ui/ScrollScreen";
import { SectionLabel } from "../../../ui/SectionLabel";
import { Skeleton } from "../../../ui/Skeleton";
import { useTheme } from "../../../ui/theme";
import { useClubStore } from "../../club/clubStore";
import { getClubBylaw } from "../api";
import { castBylawBallot, getBylawVote, getBylawVoteResult, listBylawBallots } from "../voteApi";
import { myBallot, pct } from "../voteView";

export function BylawVoteScreen() {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { id } = useLocalSearchParams<{ id: string }>();
  const voteId = typeof id === "string" ? id : "";
  const { activeClubId, clubs } = useClubStore();
  const club = clubs.find((c) => c.id === activeClubId);
  const isAdmin = club?.role === "owner" || club?.role === "admin";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  const voteQuery = useQuery({
    queryKey: ["club", activeClubId, "bylaws", "vote", voteId],
    queryFn: () => getBylawVote(voteId),
    enabled: Boolean(voteId),
  });
  const ballotsQuery = useQuery({
    queryKey: ["club", activeClubId, "bylaws", "ballots", voteId],
    queryFn: () => listBylawBallots(voteId),
    enabled: Boolean(voteId),
  });
  const resultQuery = useQuery({
    queryKey: ["club", activeClubId, "bylaws", "vote-result", voteId],
    queryFn: () => getBylawVoteResult(voteId),
    enabled: Boolean(voteId) && isAdmin,
  });
  const proposalQuery = useQuery({
    queryKey: ["club", activeClubId, "bylaws", voteQuery.data?.proposal_version_id],
    queryFn: () => getClubBylaw(activeClubId!, voteQuery.data!.proposal_version_id),
    enabled: Boolean(activeClubId && voteQuery.data?.proposal_version_id),
  });

  const vote = voteQuery.data;
  const ballots = ballotsQuery.data ?? [];
  const mine = myBallot(ballots, user?.id ?? null);
  const tally = resultQuery.data ?? null;
  const open = vote?.status === "open";
  const tz = deviceTimeZone();

  async function onCast(choice: "yes" | "no") {
    if (!voteId) return;
    setBusy(true);
    setError(false);
    try {
      await castBylawBallot(voteId, choice);
      await queryClient.invalidateQueries({
        queryKey: ["club", activeClubId, "bylaws", "ballots", voteId],
      });
      await queryClient.invalidateQueries({
        queryKey: ["club", activeClubId, "bylaws", "vote-result", voteId],
      });
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollScreen
      title={t("bylaws.vote.title")}
      backLabel={t("bylaws.back")}
      fallbackHref={"/club" as Href}
      footer={
        open ? (
          <BottomActionBar
            hint={
              mine
                ? t("bylaws.vote.casted", { choice: t(`bylaws.vote.${mine.choice}`) })
                : undefined
            }
            actions={[
              {
                label: t("bylaws.vote.no"),
                onPress: () => void onCast("no"),
                variant: "secondary",
                selected: mine?.choice === "no",
                disabled: busy,
              },
              {
                label: t("bylaws.vote.yes"),
                onPress: () => void onCast("yes"),
                variant: "primary",
                selected: mine?.choice === "yes",
                disabled: busy,
              },
            ]}
          />
        ) : vote?.status === "passed" ? (
          <BottomActionBar
            actions={[
              {
                label: t("bylaws.consent.go"),
                onPress: () => router.push("/bylaws/consent" as Href),
                variant: "primary",
              },
            ]}
          />
        ) : undefined
      }
    >
      {voteQuery.isError || ballotsQuery.isError ? (
        <Banner tone="danger" message={t("bylaws.vote.error")} />
      ) : null}
      {error ? <Banner tone="danger" message={t("bylaws.vote.castError")} /> : null}
      {voteQuery.isLoading ? (
        <Skeleton height={88} accessibilityLabel={t("bylaws.vote.loading")} />
      ) : null}
      {!voteQuery.isLoading && !vote ? (
        <Banner tone="warning" message={t("bylaws.vote.missing")} />
      ) : null}

      {vote ? (
        <Card>
          <Text
            accessibilityRole="header"
            style={{ ...theme.text.bodyStrong, color: theme.colors.ink }}
          >
            {t("bylaws.vote.deadline", {
              at: formatDateTimeLabel(vote.closes_at, tz, i18n.language),
            })}
          </Text>
          <Text
            style={{
              ...theme.text.caption,
              color: theme.colors.inkMuted,
              marginTop: theme.space[1],
            }}
          >
            {t("bylaws.vote.rules", {
              pass: pct(Number(vote.pass_ratio)),
              quorum: pct(Number(vote.quorum_ratio)),
            })}
          </Text>
          <Text
            accessibilityRole="text"
            accessibilityLabel={t(`bylaws.vote.status.${vote.status}`)}
            style={{ ...theme.text.label, color: theme.colors.ink, marginTop: theme.space[2] }}
          >
            {t(`bylaws.vote.status.${vote.status}`)}
          </Text>
        </Card>
      ) : null}

      {isAdmin && tally ? (
        <Card>
          <SectionLabel>{t("bylaws.vote.tallyTitle")}</SectionLabel>
          <Text
            accessibilityRole="text"
            accessibilityLabel={t("bylaws.vote.tally", {
              yes: tally.yes,
              no: tally.no,
              voted: tally.voted,
              members: tally.members,
            })}
            style={{ ...theme.text.bodyStrong, color: theme.colors.ink }}
          >
            {t("bylaws.vote.tally", {
              yes: tally.yes,
              no: tally.no,
              voted: tally.voted,
              members: tally.members,
            })}
          </Text>
        </Card>
      ) : null}

      <SectionLabel>{t("bylaws.vote.proposal")}</SectionLabel>
      {proposalQuery.isLoading ? (
        <Skeleton height={72} accessibilityLabel={t("bylaws.vote.loading")} />
      ) : null}
      {(proposalQuery.data?.articles ?? []).map((a) => (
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
      {proposalQuery.data && proposalQuery.data.articles.length === 0 ? (
        <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
          {t("bylaws.vote.empty")}
        </Text>
      ) : null}

      {isAdmin ? (
        <View style={{ minHeight: theme.size.touchMin, justifyContent: "center" }}>
          <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
            {t("bylaws.vote.adminHint")}
          </Text>
        </View>
      ) : null}
    </ScrollScreen>
  );
}
