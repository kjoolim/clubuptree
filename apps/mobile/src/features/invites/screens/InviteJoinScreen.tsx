/**
 * 초대 가입 (표시 이름). 회칙 동의가 켜져 있으면 SCR-008로 이어진다 (T-014, T-065).
 */
import { useRouter, type Href } from "expo-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, TextInput, View } from "react-native";

import { useAuth } from "../../../lib/auth/AuthContext";
import { Banner } from "../../../ui/Banner";
import { Button } from "../../../ui/Button";
import { useTheme } from "../../../ui/theme";
import { fontFamily } from "../../../ui/tokens";
import { acceptInvite } from "../acceptApi";
import { activateJoinedClub } from "../activateJoinedClub";
import { previewInvite } from "../api";
import { inviteBlockReason } from "../errors";

type Props = { code: string };

export function InviteJoinScreen({ code }: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const { user } = useAuth();
  const [displayName, setDisplayName] = useState("");
  const [requireRealName, setRequireRealName] = useState(false);
  const [requireBylaw, setRequireBylaw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    void previewInvite(code)
      .then((p) => {
        setRequireRealName(p.require_real_name);
        setRequireBylaw(p.requires_bylaw_consent);
      })
      .catch((err: unknown) => {
        const reason = inviteBlockReason(err) ?? "invalid";
        router.replace(`/invite/${code}/blocked?reason=${reason}` as Href);
      });
  }, [code, router]);

  async function onJoin() {
    if (requireBylaw) {
      const q = displayName.trim() ? `?name=${encodeURIComponent(displayName.trim())}` : "";
      router.push(`/invite/${code}/bylaws${q}` as Href);
      return;
    }
    setBusy(true);
    setErrorKey(null);
    try {
      const result = await acceptInvite({
        code,
        displayName: displayName.trim() || null,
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
      <View
        style={{
          flex: 1,
          padding: theme.space[4],
          justifyContent: "center",
          backgroundColor: theme.colors.bg,
        }}
      >
        <Text
          style={{
            fontFamily: fontFamily.bold,
            fontSize: theme.text.title.fontSize,
            color: theme.colors.ink,
          }}
        >
          {t("invites.join.pendingTitle")}
        </Text>
        <Text
          style={{
            fontFamily: fontFamily.regular,
            color: theme.colors.inkMuted,
            marginTop: theme.space[2],
          }}
        >
          {t("invites.join.pendingBody")}
        </Text>
      </View>
    );
  }

  return (
    <View
      style={{
        flex: 1,
        padding: theme.space[4],
        justifyContent: "center",
        backgroundColor: theme.colors.bg,
        gap: theme.space[3],
      }}
    >
      <Text
        accessibilityRole="header"
        style={{
          fontFamily: fontFamily.bold,
          fontSize: theme.text.title.fontSize,
          color: theme.colors.ink,
        }}
      >
        {t("invites.join.title")}
      </Text>
      {errorKey ? <Banner tone="danger" message={t(errorKey)} /> : null}
      {requireRealName ? (
        <TextInput
          value={displayName}
          onChangeText={setDisplayName}
          placeholder={t("invites.join.displayName")}
          accessibilityLabel={t("invites.join.displayName")}
          style={{
            borderWidth: 1,
            borderColor: theme.colors.lineStrong,
            borderRadius: theme.radius.md,
            minHeight: theme.size.touchMin,
            paddingHorizontal: theme.space[3],
            color: theme.colors.ink,
            backgroundColor: theme.colors.surface,
            fontFamily: fontFamily.regular,
          }}
        />
      ) : null}
      <Button
        label={requireBylaw ? t("invites.join.nextBylaws") : t("invites.join.submit")}
        onPress={() => void onJoin()}
        loading={busy}
        size="lg"
        accessibilityLabel={requireBylaw ? t("invites.join.nextBylaws") : t("invites.join.submit")}
      />
    </View>
  );
}
