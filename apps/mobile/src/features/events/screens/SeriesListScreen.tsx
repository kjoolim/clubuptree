import { router, useFocusEffect, type Href } from "expo-router";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, Text, View } from "react-native";

import { deviceTimeZone, formatDateLabel, utcToZoned } from "../../../lib/datetime";
import { Banner } from "../../../ui/Banner";
import { BottomSheet } from "../../../ui/BottomSheet";
import { Button } from "../../../ui/Button";
import { ScreenHeader } from "../../../ui/ScreenHeader";
import { Skeleton } from "../../../ui/Skeleton";
import { useTheme } from "../../../ui/theme";
import { useClubStore } from "../../club/clubStore";
import { cancelEvent, listSeries, type SeriesSummary } from "../api";
import { ruleParts } from "../repeatForm";
import { ruleLabel, type Translate } from "../repeatView";

/** SCR-439 반복 일정 목록: 규칙·다음 날짜·남은 횟수·[끝내기], 줄을 누르면 연간 일정표 (FR-A31·A32 ⑥·A33, T-020c~e) */
export function SeriesListScreen() {
  const { t: tr, i18n } = useTranslation();
  const t: Translate = (k, o) => tr(k, o ?? {});
  const theme = useTheme();
  const clubId = useClubStore((s) => s.activeClubId);
  const isAdmin = useClubStore((s) => {
    const role = s.clubs.find((c) => c.id === s.activeClubId)?.role;
    return role === "owner" || role === "admin";
  });
  const [rows, setRows] = useState<SeriesSummary[] | null>(null);
  const [error, setError] = useState(false);
  const [ending, setEnding] = useState<SeriesSummary | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!clubId) return;
    setError(false);
    try {
      setRows(await listSeries(clubId, new Date()));
    } catch {
      setError(true);
    }
  }, [clubId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  // 끝내기 = 다음 회차부터 이후 일정 모두 취소 (FR-A32 ④⑥, cancel_event following)
  async function end(s: SeriesSummary) {
    if (!s.nextEventId) return;
    setBusy(true);
    setError(false);
    try {
      await cancelEvent(s.nextEventId, "following", null);
      setEnding(null);
      setNotice(t("events.series.ended", { title: s.title }));
      await load();
    } catch {
      setEnding(null);
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  const tz = deviceTimeZone();
  const line = (s: SeriesSummary) => {
    const parts = ruleParts(s.rrule);
    return [parts ? ruleLabel(parts, t) : s.rrule, s.time].join(" ");
  };
  const status = (s: SeriesSummary) => {
    if (!s.nextAt) return t("events.series.noUpcoming");
    const next = t("events.series.next", {
      date: formatDateLabel(utcToZoned(s.nextAt, tz).date, i18n.language),
    });
    return [
      next,
      s.continuous
        ? t("events.series.continuous")
        : t("events.series.remaining", { count: s.remaining }),
    ].join(" · ");
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <ScreenHeader
        title={t("events.series.title")}
        leading={{
          kind: "back",
          label: t("events.series.back"),
          onPress: () => (router.canGoBack() ? router.back() : router.replace("/club/settings")),
        }}
      />
      <ScrollView contentContainerStyle={{ padding: theme.space[4], gap: theme.space[3] }}>
        {error ? (
          <>
            <Banner tone="danger" message={t("events.series.error")} />
            <Button
              label={t("events.series.retry")}
              variant="secondary"
              onPress={() => void load()}
            />
          </>
        ) : null}
        {notice ? <Banner tone="info" message={notice} /> : null}
        {!rows && !error ? <Skeleton height={theme.size.touchMin * 3} /> : null}
        {rows && rows.length === 0 ? (
          <View style={{ padding: theme.space[6], gap: theme.space[2], alignItems: "center" }}>
            <Text style={{ ...theme.text.bodyStrong, color: theme.colors.ink }}>
              {t("events.series.empty")}
            </Text>
            <Text style={{ ...theme.text.body, color: theme.colors.inkMuted, textAlign: "center" }}>
              {t("events.series.emptyHint")}
            </Text>
          </View>
        ) : null}
        {rows && rows.length > 0 ? (
          <View
            accessibilityRole="list"
            style={{
              backgroundColor: theme.colors.surface,
              borderRadius: theme.radius.md,
              paddingHorizontal: theme.space[4],
            }}
          >
            {rows.map((s, i) => (
              <View
                key={s.id}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: theme.space[3],
                  borderTopWidth: i === 0 ? 0 : 1,
                  borderTopColor: theme.colors.line,
                }}
              >
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={[s.title, line(s), status(s)].join(", ")}
                  accessibilityHint={t("events.series.openPlan")}
                  onPress={() => router.push(`/club/series/${s.id}` as Href)}
                  style={{
                    flex: 1,
                    minHeight: theme.size.touchMin,
                    paddingVertical: theme.space[3],
                    gap: theme.space[1],
                  }}
                >
                  <Text style={{ ...theme.text.bodyStrong, color: theme.colors.ink }}>
                    {s.title}
                  </Text>
                  <Text style={{ ...theme.text.body, color: theme.colors.ink }}>{line(s)}</Text>
                  <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
                    {status(s)}
                  </Text>
                </Pressable>
                {isAdmin && s.nextEventId ? (
                  <Button
                    label={t("events.series.end")}
                    accessibilityLabel={t("events.series.endLabel", { title: s.title })}
                    variant="secondary"
                    onPress={() => setEnding(s)}
                  />
                ) : null}
              </View>
            ))}
          </View>
        ) : null}
      </ScrollView>
      <BottomSheet
        visible={ending !== null}
        title={t("events.series.endAsk")}
        closeLabel={t("events.series.endClose")}
        onClose={() => setEnding(null)}
      >
        <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
          {ending?.nextAt
            ? t("events.series.endHint", {
                date: formatDateLabel(utcToZoned(ending.nextAt, tz).date, i18n.language),
                count: ending.remaining,
              })
            : ""}
        </Text>
        <Button
          size="lg"
          label={t("events.series.endConfirm")}
          disabled={busy}
          onPress={() => ending && void end(ending)}
        />
      </BottomSheet>
    </View>
  );
}
