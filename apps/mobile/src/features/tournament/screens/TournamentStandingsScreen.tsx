import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, Text, View } from "react-native";

import { deviceTimeZone, formatDateLabel, utcToZoned } from "../../../lib/datetime";
import { canRenderCardImage, type CardImage } from "../../../lib/platform/shareImage";
import { Banner } from "../../../ui/Banner";
import { Button } from "../../../ui/Button";
import { RankList } from "../../../ui/RankList";
import { ScreenHeader } from "../../../ui/ScreenHeader";
import { SegmentedControl } from "../../../ui/SegmentedControl";
import { Skeleton } from "../../../ui/Skeleton";
import { useTheme } from "../../../ui/theme";
import { fontFamily } from "../../../ui/tokens";
import { listEventAwards, type EventAward } from "../../awards/api";
import { AwardList } from "../../awards/components/AwardList";
import { useClubStore } from "../../club/clubStore";
import { getEventDetail } from "../../events/rsvpApi";
import { drawListCard, listCardSize } from "../../share/listCard";
import { ShareActions } from "../../share/ShareActions";
import { getTournamentStandings, type TournamentStandingRow } from "../api";
import {
  buildResultCardModel,
  buildResultShareText,
  standingMeta,
  standingScore,
  type StandingsMode,
} from "../resultShare";

type Loaded = {
  title: string;
  date: string;
  rows: TournamentStandingRow[];
  awards: EventAward[];
};

/** SCR-208 월례회 순위 (FR-B13·B16): 그로스/네트 → 순위 목록(목업 Ranking) → 확정된 시상 → 결과 카드 공유 */
export function TournamentStandingsScreen() {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const clubName = useClubStore((s) => s.clubs.find((c) => c.id === s.activeClubId)?.name ?? "");
  const locale = i18n?.language ?? "ko";
  const [mode, setMode] = useState<StandingsMode>("gross");
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState(false);

  const reload = useCallback(async () => {
    if (!id) return;
    setError(false);
    try {
      const [detail, rows] = await Promise.all([
        getEventDetail(id),
        getTournamentStandings(id, mode),
      ]);
      const awards = await listEventAwards(detail.event.club_id, id).catch(() => []);
      setData({
        title: detail.event.title,
        date: utcToZoned(detail.event.starts_at, deviceTimeZone()).date,
        rows,
        awards,
      });
    } catch {
      setError(true);
    }
  }, [id, mode]);

  useEffect(() => {
    void reload();
  }, [reload]);

  function back() {
    if (router.canGoBack()) router.back();
    else if (id) router.replace(`/event/${id}`);
  }

  const dateLabel = data ? formatDateLabel(data.date, locale) : "";
  const tr = (key: string, opts?: Record<string, unknown>) => t(key, opts ?? {});
  const shareInput = data
    ? { clubName, title: data.title, dateLabel, locale, mode, rows: data.rows, awards: data.awards }
    : null;
  const buildText = () => (shareInput ? buildResultShareText(shareInput, tr) : "");
  const buildCard = (): CardImage => {
    const model = buildResultCardModel(shareInput!, tr);
    return {
      ...listCardSize(model),
      fileName: t("tournament.share.fileName", { date: data!.date }),
      title: model.title,
      text: buildText(),
      draw: (ctx) => drawListCard(ctx, model),
    };
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <ScreenHeader
        title={t("tournament.standings.title")}
        subtitle={data ? `${data.title} · ${dateLabel}` : undefined}
        leading={{ kind: "back", label: t("events.detail.back"), onPress: back }}
      />
      <ScrollView contentContainerStyle={{ padding: theme.space[4], gap: theme.space[4] }}>
        <SegmentedControl
          value={mode}
          onChange={(v) => setMode(v as StandingsMode)}
          accessibilityLabel={t("tournament.standings.modeLabel")}
          options={[
            { value: "gross", label: t("tournament.standings.mode.gross") },
            { value: "net", label: t("tournament.standings.mode.net") },
          ]}
        />
        {error ? (
          <>
            <Banner tone="danger" message={t("tournament.standings.error")} />
            <Button label={t("teams.retry")} onPress={() => void reload()} />
          </>
        ) : !data ? (
          <>
            <Skeleton height={theme.size.touchMin * 3} />
            <Skeleton height={theme.size.touchMin * 3} />
          </>
        ) : data.rows.length === 0 ? (
          <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
            {t("tournament.standings.empty")}
          </Text>
        ) : (
          <>
            <RankList
              accessibilityLabel={t(`tournament.share.section.${mode}`)}
              rows={data.rows.map((r) => {
                const meta = standingMeta(r, mode, locale, tr);
                const score = standingScore(r, mode);
                return {
                  key: r.user_id,
                  rank: String(r.rank),
                  highlight: r.rank === 1,
                  initial: r.name.slice(0, 1),
                  name: r.name,
                  meta,
                  value: String(score),
                  accessibilityLabel: t("tournament.standings.rowLabel", {
                    rank: r.rank,
                    name: r.name,
                    score,
                    meta,
                  }),
                };
              })}
            />
            {data.awards.length ? (
              <View style={{ gap: theme.space[2] }}>
                <Text
                  accessibilityRole="header"
                  style={{
                    ...theme.text.label,
                    fontFamily: fontFamily.semibold,
                    color: theme.colors.ink,
                  }}
                >
                  {t("tournament.share.section.awards")}
                </Text>
                <AwardList awards={data.awards} />
              </View>
            ) : null}
            <ShareActions
              title={t("tournament.share.cardTitle", { title: data.title })}
              buildText={buildText}
              buildCard={canRenderCardImage ? buildCard : undefined}
            />
          </>
        )}
      </ScrollView>
    </View>
  );
}
