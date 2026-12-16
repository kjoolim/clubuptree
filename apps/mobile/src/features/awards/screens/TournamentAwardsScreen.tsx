import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, Text, TextInput, View } from "react-native";

import { deviceTimeZone, formatDateLabel, utcToZoned } from "../../../lib/datetime";
import { canRenderCardImage, type CardImage } from "../../../lib/platform/shareImage";
import { Badge } from "../../../ui/Badge";
import { Banner } from "../../../ui/Banner";
import { BottomActionBar } from "../../../ui/BottomActionBar";
import { Button } from "../../../ui/Button";
import { ListRow } from "../../../ui/ListRow";
import { ScreenHeader } from "../../../ui/ScreenHeader";
import { Skeleton } from "../../../ui/Skeleton";
import { useTheme } from "../../../ui/theme";
import { fontFamily } from "../../../ui/tokens";
import { useClubStore } from "../../club/clubStore";
import { listClubMembers } from "../../club/membersApi";
import { getEventDetail } from "../../events/rsvpApi";
import { drawListCard, listCardSize } from "../../share/listCard";
import { ShareActions } from "../../share/ShareActions";
import { buildAwardsCardModel, buildAwardsShareText } from "../../tournament/resultShare";
import {
  confirmAwards,
  listAwardTypes,
  listEventAwards,
  previewAwards,
  type AwardPreviewRow,
  type AwardTypeRow,
  type EventAward,
} from "../api";
import { AwardList } from "../components/AwardList";

type Loaded = {
  title: string;
  date: string;
  names: Record<string, string>;
  notJoinedIds: Set<string>;
  awards: EventAward[];
  types: AwardTypeRow[];
  preview: AwardPreviewRow[];
};

/** SCR-211 시상 (FR-H02·H03): 확정되면 결과 카드 공유, 확정 전에는 운영진만 미리보기·확정. 회원은 확정 결과만 */
export function TournamentAwardsScreen() {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const { id: eventId } = useLocalSearchParams<{ id: string }>();
  const club = useClubStore((s) => s.clubs.find((c) => c.id === s.activeClubId));
  const isAdmin = club?.role === "owner" || club?.role === "admin";
  const locale = i18n?.language ?? "ko";
  const [data, setData] = useState<Loaded | null>(null);
  const [overrideReasons, setOverrideReasons] = useState<Record<string, string>>({});
  const [loadError, setLoadError] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);

  const reload = useCallback(async () => {
    if (!eventId) return;
    setLoadError(false);
    try {
      const detail = await getEventDetail(eventId);
      const clubId = detail.event.club_id;
      const members = await listClubMembers(clubId).catch(() => []);
      const notJoinedIds = new Set(members.filter((m) => m.is_placeholder).map((m) => m.user_id));
      const awards = await listEventAwards(clubId, eventId);
      const needPreview = isAdmin && awards.length === 0;
      const [types, preview] = needPreview
        ? await Promise.all([listAwardTypes(clubId), previewAwards(eventId)])
        : [[], []];
      setData({
        title: detail.event.title,
        date: utcToZoned(detail.event.starts_at, deviceTimeZone()).date,
        names: Object.fromEntries(detail.going.map((g) => [g.user_id, g.name])),
        notJoinedIds,
        awards,
        types,
        preview,
      });
    } catch {
      setLoadError(true);
    }
  }, [eventId, isAdmin]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const typeById = useMemo(
    () => Object.fromEntries((data?.types ?? []).map((x) => [x.id, x])),
    [data?.types],
  );

  function back() {
    if (router.canGoBack()) router.back();
    else if (eventId) router.replace(`/event/${eventId}`);
  }

  function displayUser(userId: string | null) {
    if (!userId) return t("awards.preview.none");
    const name = data?.names[userId] ?? t("awards.preview.unknownMember");
    return data?.notJoinedIds.has(userId) ? `${name}, ${t("roster.badgeNotJoined")}` : name;
  }

  async function onConfirm() {
    if (!eventId || !data) return;
    setBusy(true);
    setSaveError(false);
    setSaved(false);
    try {
      const grants = data.preview
        .filter((r) => r.user_id)
        .map((r) => ({ award_type_id: r.award_type_id, user_id: r.user_id!, basis: r.basis }));
      const overrides = Object.entries(overrideReasons)
        .filter(([, reason]) => reason.trim())
        .map(([awardTypeId, reason]) => ({
          award_type_id: awardTypeId,
          user_id: data.preview.find((r) => r.award_type_id === awardTypeId)?.user_id ?? "",
          reason: reason.trim(),
        }))
        .filter((o) => o.user_id);
      await confirmAwards(eventId, grants, overrides);
      setSaved(true);
      await reload();
    } catch {
      setSaveError(true);
    } finally {
      setBusy(false);
    }
  }

  const dateLabel = data ? formatDateLabel(data.date, locale) : "";
  const tr = (key: string, opts?: Record<string, unknown>) => t(key, opts ?? {});
  const shareInput = data
    ? { clubName: club?.name ?? "", title: data.title, dateLabel, locale, awards: data.awards }
    : null;
  const buildText = () => (shareInput ? buildAwardsShareText(shareInput, tr) : "");
  const buildCard = (): CardImage => {
    const model = buildAwardsCardModel(shareInput!, tr);
    return {
      ...listCardSize(model),
      fileName: t("tournament.share.awardsFileName", { date: data!.date }),
      title: model.title,
      text: buildText(),
      draw: (ctx) => drawListCard(ctx, model),
    };
  };

  const confirmed = !!data && data.awards.length > 0;
  const previewing = !!data && !confirmed && isAdmin;

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <ScreenHeader
        title={t(previewing ? "awards.preview.title" : "awards.result.title")}
        subtitle={data ? `${data.title} · ${dateLabel}` : undefined}
        leading={{ kind: "back", label: t("events.detail.back"), onPress: back }}
      />
      <ScrollView contentContainerStyle={{ padding: theme.space[4], gap: theme.space[3] }}>
        {loadError ? (
          <>
            <Banner tone="danger" message={t("awards.preview.error")} />
            <Button label={t("teams.retry")} onPress={() => void reload()} />
          </>
        ) : !data ? (
          <>
            <Skeleton height={theme.size.touchMin * 3} />
            <Skeleton height={theme.size.touchMin * 2} />
          </>
        ) : confirmed ? (
          <>
            {saved ? <Banner tone="info" message={t("awards.preview.confirmed")} /> : null}
            <AwardList awards={data.awards} />
            <ShareActions
              title={t("tournament.share.awardsCardTitle", { title: data.title })}
              buildText={buildText}
              buildCard={canRenderCardImage ? buildCard : undefined}
            />
          </>
        ) : !isAdmin ? (
          <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
            {t("awards.result.notYet")}
          </Text>
        ) : (
          <>
            <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
              {t("awards.preview.hint")}
            </Text>
            {saveError ? <Banner tone="danger" message={t("awards.preview.error")} /> : null}
            {data.preview.length === 0 ? (
              <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
                {t("awards.preview.empty")}
              </Text>
            ) : null}
            {data.preview.map((item) => {
              const label = typeById[item.award_type_id]?.name ?? t("awards.preview.unknownAward");
              const skipText = item.skipped
                .map((s) => t(`awards.skip.${s.reason}`, { name: displayUser(s.user_id) }))
                .join(" · ");
              const warnText = (item.warnings ?? []).join(", ");
              return (
                <View
                  key={item.award_type_id}
                  style={{
                    gap: theme.space[2],
                    paddingBottom: theme.space[3],
                    borderBottomWidth: 1,
                    borderBottomColor: theme.colors.line,
                  }}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", gap: theme.space[2] }}>
                    <View style={{ flex: 1 }}>
                      <ListRow
                        title={label}
                        subtitle={t("awards.preview.winner", { name: displayUser(item.user_id) })}
                      />
                    </View>
                    {item.user_id && data.notJoinedIds.has(item.user_id) ? (
                      <Badge label={t("roster.badgeNotJoined")} variant="warning-soft" />
                    ) : null}
                  </View>
                  {skipText ? (
                    <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
                      {t("awards.preview.skipped")}: {skipText}
                    </Text>
                  ) : null}
                  {warnText ? <Banner tone="warning" message={warnText} /> : null}
                  <TextInput
                    value={overrideReasons[item.award_type_id] ?? ""}
                    onChangeText={(v) =>
                      setOverrideReasons((prev) => ({ ...prev, [item.award_type_id]: v }))
                    }
                    accessibilityLabel={t("awards.preview.overrideReasonFor", { award: label })}
                    placeholder={t("awards.preview.overrideReason")}
                    placeholderTextColor={theme.colors.inkMuted}
                    style={{
                      ...theme.text.body,
                      fontFamily: fontFamily.regular,
                      minHeight: theme.size.touchMin,
                      borderWidth: 1,
                      borderColor: theme.colors.line,
                      borderRadius: theme.radius.md,
                      paddingHorizontal: theme.space[3],
                      color: theme.colors.ink,
                    }}
                  />
                </View>
              );
            })}
          </>
        )}
      </ScrollView>
      {previewing ? (
        <BottomActionBar
          actions={[
            {
              label: t("awards.preview.refresh"),
              onPress: () => void reload(),
              variant: "secondary",
              disabled: busy,
            },
            {
              label: t("awards.preview.confirm"),
              onPress: () => void onConfirm(),
              variant: "primary",
              disabled: busy || data.preview.every((r) => !r.user_id),
            },
          ]}
        />
      ) : null}
    </View>
  );
}
