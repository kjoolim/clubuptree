/**
 * SCR-504 레벨업 축하 모달 (FR-C01, FLOW-13).
 * 전용 목업 없음 → 토큰·LevelAvatar. 브랜드 주행동은 [확인] 하나, 브라스는 레벨·XP만.
 * 레벨이 확인한 레벨보다 높을 때만, 확인에 성공하면 그 레벨은 다시 안 뜬다.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Modal, Text, View } from "react-native";

import { useAuth } from "../../lib/auth/AuthContext";
import { Button } from "../../ui/Button";
import { LevelAvatar } from "../../ui/LevelAvatar";
import { useTheme } from "../../ui/theme";
import { tabularNums } from "../../ui/tokens";
import { useClubStore } from "../club/clubStore";
import { ackLevelCelebration, getMyGrowth, growthQueryKey, type GrowthClub } from "./growthApi";

function sortPending(rows: GrowthClub[], activeClubId: string | null): GrowthClub[] {
  return rows
    .filter((row) => row.pending)
    .sort((a, b) => {
      if (a.club_id === activeClubId) return -1;
      if (b.club_id === activeClubId) return 1;
      return a.name.localeCompare(b.name, "ko");
    });
}

export function LevelUpGate() {
  const { session, user, profile } = useAuth();
  const { activeClubId } = useClubStore();
  const queryClient = useQueryClient();
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const [error, setError] = useState(false);

  const growthQuery = useQuery({
    queryKey: growthQueryKey(user?.id),
    queryFn: getMyGrowth,
    enabled: Boolean(session && user?.id),
    // 실패 시 무한 재시도하면 screens의 networkidle이 끝나지 않는다
    retry: false,
  });

  const current = useMemo(
    () => sortPending(growthQuery.data ?? [], activeClubId)[0],
    [activeClubId, growthQuery.data],
  );

  useEffect(() => {
    setError(false);
  }, [current?.club_id, current?.level]);

  const ack = useMutation({
    mutationFn: (clubId: string) => ackLevelCelebration(clubId),
    onSuccess: async () => {
      setError(false);
      await queryClient.invalidateQueries({ queryKey: growthQueryKey(user?.id) });
    },
    onError: () => setError(true),
  });

  if (!current) return null;

  const initial = (profile?.nickname ?? t("topBar.profileInitial")).slice(0, 1);
  const xpText = t("me.growth.xp", {
    xp: new Intl.NumberFormat(i18n.language).format(current.xp),
  });
  const jumped = current.level > current.celebrated_level + 1;

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (!ack.isPending) ack.mutate(current.club_id);
      }}
    >
      <View style={{ flex: 1, justifyContent: "center", padding: theme.space[4] }}>
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            backgroundColor: theme.colors.ink,
            opacity: 0.4,
          }}
        />
        <View
          accessibilityViewIsModal
          style={{
            backgroundColor: theme.colors.surface,
            borderRadius: theme.radius.lg,
            padding: theme.space[6],
            gap: theme.space[4],
          }}
        >
          <View style={{ alignItems: "center" }}>
            <LevelAvatar
              label={initial}
              level={current.level}
              progress={1}
              size="lg"
              badgeLabel={t("me.profile.level", { level: current.level })}
              accessibilityLabel={t("me.levelUp.a11y", {
                club: current.name,
                level: current.level,
              })}
            />
          </View>
          <Text
            accessibilityRole="header"
            style={{ ...theme.text.title, color: theme.colors.ink, textAlign: "center" }}
          >
            {t("me.levelUp.title")}
          </Text>
          <Text
            style={{
              ...theme.text.display,
              color: theme.colors.accent,
              textAlign: "center",
              ...tabularNums,
            }}
          >
            {t("me.growth.level", { level: current.level })}
          </Text>
          <Text style={{ ...theme.text.body, color: theme.colors.ink, textAlign: "center" }}>
            {t("me.levelUp.body", { club: current.name, level: current.level })}
          </Text>
          {jumped ? (
            <Text
              style={{ ...theme.text.caption, color: theme.colors.inkMuted, textAlign: "center" }}
            >
              {t("me.levelUp.jumped", { from: current.celebrated_level })}
            </Text>
          ) : null}
          <Text
            style={{
              ...theme.text.bodyStrong,
              color: theme.colors.accent,
              textAlign: "center",
              ...tabularNums,
            }}
          >
            {xpText}
          </Text>
          {error ? (
            <Text
              style={{ ...theme.text.caption, color: theme.colors.danger, textAlign: "center" }}
            >
              {t("me.levelUp.error")}
            </Text>
          ) : null}
          <Button
            label={t("me.levelUp.confirm")}
            size="lg"
            loading={ack.isPending}
            onPress={() => ack.mutate(current.club_id)}
          />
        </View>
      </View>
    </Modal>
  );
}
