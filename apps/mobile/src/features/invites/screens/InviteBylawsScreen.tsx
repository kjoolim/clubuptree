/**
 * SCR-008 가입 시 회칙 동의 (FR-F06, FLOW-01, T-065)
 */
import { router, type Href } from "expo-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text } from "react-native";

import { useAuth } from "../../../lib/auth/AuthContext";
import { Banner } from "../../../ui/Banner";
import { BottomActionBar } from "../../../ui/BottomActionBar";
import { Card } from "../../../ui/Card";
import { ScrollScreen } from "../../../ui/ScrollScreen";
import { Skeleton } from "../../../ui/Skeleton";
import { useTheme } from "../../../ui/theme";
import { acceptInvite } from "../acceptApi";
import { activateJoinedClub } from "../activateJoinedClub";
import { previewInvite, type InvitePreview } from "../api";
import { inviteBlockReason } from "../errors";

type Props = { code: string; displayName: string };

export function InviteBylawsScreen({ code, displayName }: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { user } = useAuth();
  const [preview, setPreview] = useState<InvitePreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    previewInvite(code)
      .then((data) => {
        if (!cancelled) setPreview(data);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const reason = inviteBlockReason(err) ?? "invalid";
        router.replace(`/invite/${code}/blocked?reason=${reason}` as Href);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [code, router]);

  async function onAgree() {
    const versionId = preview?.bylaw_summary?.version_id;
    if (!versionId) {
      setErrorKey("invites.bylaws.missing");
      return;
    }
    setBusy(true);
    setErrorKey(null);
    try {
      const result = await acceptInvite({
        code,
        displayName: displayName.trim() || null,
        bylawVersionId: versionId,
      });
      if (result.status === "pending") {
        setPending(true);
        return;
      }
      // FLOW-01: 가입한 클럽을 활성으로 두고 홈으로 (T-015a)
      if (user?.id) await activateJoinedClub(user.id, result.club_id);
      router.replace(`/home?clubId=${result.club_id}` as Href);
    } catch (err: unknown) {
      const reason = inviteBlockReason(err);
      if (reason) {
        router.replace(`/invite/${code}/blocked?reason=${reason}` as Href);
        return;
      }
      setErrorKey("invites.join.failed");
    } finally {
      setBusy(false);
    }
  }

  if (pending) {
    return (
      <ScrollScreen title={t("invites.join.pendingTitle")} backLabel={t("invites.landing.back")}>
        <Text
          accessibilityRole="text"
          accessibilityLabel={t("invites.join.pendingBody")}
          style={{ ...theme.text.body, color: theme.colors.inkMuted }}
        >
          {t("invites.join.pendingBody")}
        </Text>
      </ScrollScreen>
    );
  }

  const articles = preview?.bylaw_summary?.articles ?? [];

  return (
    <ScrollScreen
      title={t("invites.bylaws.title")}
      backLabel={t("invites.landing.back")}
      fallbackHref={`/invite/${code}` as Href}
      footer={
        <BottomActionBar
          actions={[
            {
              label: t("invites.bylaws.submit"),
              onPress: () => void onAgree(),
              variant: "primary",
              disabled: busy || loading || articles.length === 0,
            },
          ]}
        />
      }
    >
      {errorKey ? <Banner tone="danger" message={t(errorKey)} /> : null}
      {loading ? <Skeleton height={88} accessibilityLabel={t("invites.bylaws.loading")} /> : null}
      {!loading && articles.length === 0 ? (
        <Banner tone="warning" message={t("invites.bylaws.missing")} />
      ) : null}
      <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
        {t("invites.bylaws.lead", { club: preview?.club.name ?? "" })}
      </Text>
      {articles.map((a) => (
        <Card key={`${a.number}-${a.title}`}>
          <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>{a.number}</Text>
          <Text style={{ ...theme.text.bodyStrong, color: theme.colors.ink }}>{a.title}</Text>
          <Text style={{ ...theme.text.body, color: theme.colors.ink, marginTop: theme.space[1] }}>
            {a.body}
          </Text>
        </Card>
      ))}
    </ScrollScreen>
  );
}
