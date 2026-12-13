import { router, useFocusEffect, type Href } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, Text, View } from "react-native";

import { deviceTimeZone, formatDateLabel } from "../../../lib/datetime";
import { canRenderCardImage, type CardImage } from "../../../lib/platform/shareImage";
import { Banner } from "../../../ui/Banner";
import { BottomActionBar } from "../../../ui/BottomActionBar";
import { BottomSheet } from "../../../ui/BottomSheet";
import { Button } from "../../../ui/Button";
import { ScreenHeader } from "../../../ui/ScreenHeader";
import { Skeleton } from "../../../ui/Skeleton";
import { useTheme } from "../../../ui/theme";
import { fontFamily } from "../../../ui/tokens";
import { useClubStore } from "../../club/clubStore";
import { listPlaces, type Place } from "../../places/api";
import { activePlaces } from "../../places/placeView";
import { drawListCard, listCardSize } from "../../share/listCard";
import { ShareActions } from "../../share/ShareActions";
import { PlanRowSheet } from "../components/PlanRowSheet";
import { copySeriesNextYear, getSeriesPlan, updateSeriesPlan, type SeriesPlan } from "../planApi";
import type { Translate } from "../repeatView";
import {
  carriedPlaces,
  collapseFrom,
  monthOf,
  planCardModel,
  planEdits,
  planRows,
  planShareText,
  planSummary,
  planTitle,
  planYear,
  planYearLabel,
  rowPlace,
  rowTime,
  shortDate,
  withRowDraft,
  type PlanDraft,
  type PlanRow,
} from "../yearPlan";

/** SCR-439a 연간 일정표 (FR-A33, 목업 YearPlan): 회원은 보기·공유, 운영진은 줄 편집 → 한 번에 저장, 다음 해 이어 만들기 */
export function YearPlanScreen({ seriesId }: { seriesId: string }) {
  const { t: tr, i18n } = useTranslation();
  const t: Translate = (k, o) => tr(k, o ?? {});
  const theme = useTheme();
  const tz = deviceTimeZone();
  const club = useClubStore((s) => s.clubs.find((c) => c.id === s.activeClubId));
  const isAdmin = club?.role === "owner" || club?.role === "admin";
  const isGolf = club?.sport === "golf";
  const [plan, setPlan] = useState<SeriesPlan | null>(null);
  const [places, setPlaces] = useState<Place[]>([]);
  const [error, setError] = useState(false);
  const [draft, setDraft] = useState<PlanDraft>({});
  const [editing, setEditing] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [saveError, setSaveError] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [copying, setCopying] = useState(false);
  const [carry, setCarry] = useState(true);

  const load = useCallback(async () => {
    setError(false);
    try {
      setPlan(await getSeriesPlan(seriesId));
    } catch {
      setError(true);
    }
  }, [seriesId]);

  useEffect(() => {
    setPlan(null);
    setDraft({});
    setExpanded(false);
  }, [seriesId]);

  // 다음 해를 만들고 돌아오면 [이어 만들기]가 [보기]로 바뀌어야 한다
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  useEffect(() => {
    if (!plan || !isAdmin) return;
    let alive = true;
    listPlaces(plan.series.club_id)
      .then((list) => alive && setPlaces(activePlaces(list)))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [plan, isAdmin]);

  const now = useMemo(() => new Date(), [plan]);
  const rows = useMemo(() => (plan ? planRows(plan, draft, now, tz) : []), [plan, draft, now, tz]);
  const savedRows = useMemo(() => (plan ? planRows(plan, {}, now, tz) : []), [plan, now, tz]);
  const changedCount = Object.keys(draft).length;
  const fold = plan && !expanded ? collapseFrom(rows, plan.items) : null;
  const shown = fold === null ? rows : rows.slice(0, fold);
  const folded = fold === null ? [] : rows.slice(fold);
  const editingRow = rows.find((r) => r.id === editing) ?? null;
  // 이어 만들기 버튼 연도: 시리즈 기간 끝 해 + 1 (제목 연도와 같은 기준)
  const nextYear = plan
    ? Number(planYearLabel(plan).split("~").pop()) + 1
    : 0;
  const bounded = plan ? plan.series.until_date !== null || plan.series.max_count !== null : false;
  const carryList = plan ? carriedPlaces(plan, tz, t) : [];

  function back() {
    if (router.canGoBack()) router.back();
    else router.replace("/club/series" as Href);
  }

  async function save() {
    if (!plan || changedCount === 0) return;
    setBusy(true);
    setSaveError(false);
    setNotice(null);
    try {
      const result = await updateSeriesPlan(plan.series.id, planEdits(plan, draft, tz));
      const parts = [t("events.plan.saved", { count: result.updated + result.cancelled })];
      if (result.skipped_with_records > 0) {
        parts.push(t("events.plan.skipped", { count: result.skipped_with_records }));
      }
      setNotice(parts.join(" "));
      setDraft({});
      await load();
    } catch {
      setSaveError(true);
    } finally {
      setBusy(false);
    }
  }

  async function copyNext() {
    if (!plan) return;
    setBusy(true);
    setSaveError(false);
    try {
      const out = await copySeriesNextYear(plan.series.id, carryList.length > 0 && carry);
      setCopying(false);
      router.push(`/club/series/${out.series_id}` as Href);
    } catch {
      setCopying(false);
      setSaveError(true);
    } finally {
      setBusy(false);
    }
  }

  const buildText = () => (plan ? planShareText(plan, savedRows, isGolf, t) : "");
  const buildCard = (): CardImage => {
    const model = planCardModel(plan!, savedRows, isGolf, club?.name ?? "", t);
    return {
      ...listCardSize(model),
      fileName: t("events.plan.fileName", { year: planYear(plan!) }),
      title: model.title,
      text: buildText(),
      draw: (ctx) => drawListCard(ctx, model),
    };
  };

  const rowView = (row: PlanRow, i: number) => {
    const canEdit = isAdmin && row.editable;
    const struck = row.cancelled;
    const highlight = row.changed && !struck;
    const label = [
      formatDateLabel(row.date, i18n.language),
      rowPlace(row, t),
      rowTime(row, isGolf, t),
      row.changed ? t("events.plan.changedTag") : null,
      row.hasRecords ? t("events.plan.hasRecords") : null,
    ]
      .filter(Boolean)
      .join(", ");
    const content = (
      <>
        <Text
          style={{
            ...theme.text.bodyStrong,
            width: theme.space[8] + theme.space[6],
            color: struck ? theme.colors.inkMuted : theme.colors.ink,
            textDecorationLine: struck ? "line-through" : "none",
          }}
        >
          {shortDate(row.date, t)}
        </Text>
        <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: theme.space[1] }}>
          <Text
            numberOfLines={1}
            style={{
              ...theme.text.body,
              flexShrink: 1,
              color: struck ? theme.colors.inkMuted : theme.colors.ink,
              textDecorationLine: struck ? "line-through" : "none",
            }}
          >
            {rowPlace(row, t)}
          </Text>
          {highlight ? (
            <Text
              style={{
                ...theme.text.caption,
                fontFamily: fontFamily.bold,
                color: theme.colors.warning,
                backgroundColor: theme.colors.warningSoft,
                borderRadius: theme.radius.sm,
                paddingHorizontal: theme.space[1],
              }}
            >
              {t("events.plan.changedTag")}
            </Text>
          ) : null}
        </View>
        <Text
          style={{
            ...theme.text.body,
            color: highlight ? theme.colors.ink : theme.colors.inkMuted,
          }}
        >
          {rowTime(row, isGolf, t)}
        </Text>
      </>
    );
    const style = {
      flexDirection: "row" as const,
      alignItems: "center" as const,
      gap: theme.space[2],
      minHeight: theme.size.touchMin,
      paddingVertical: theme.space[2],
      paddingHorizontal: theme.space[2],
      marginHorizontal: -theme.space[2],
      borderRadius: highlight ? theme.radius.sm : 0,
      backgroundColor: highlight ? theme.colors.warningSoft : "transparent",
      borderTopWidth: i === 0 || highlight ? 0 : 1,
      borderTopColor: theme.colors.line,
    };
    return canEdit ? (
      <Pressable
        key={row.id}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint={t("events.plan.rowHint")}
        onPress={() => setEditing(row.id)}
        style={style}
      >
        {content}
      </Pressable>
    ) : (
      <View key={row.id} accessibilityRole="text" accessibilityLabel={label} style={style}>
        {content}
      </View>
    );
  };

  const foldLabel = () => {
    const first = folded[0]!;
    const last = folded[folded.length - 1]!;
    const from = monthOf(first.date);
    const to = monthOf(last.date);
    return t(from === to ? "events.plan.foldOne" : "events.plan.fold", {
      from,
      to,
      count: folded.length,
      place: rowPlace(first, t),
    });
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <ScreenHeader
        title={plan ? planTitle(plan, t) : t("events.plan.loadingTitle")}
        leading={{ kind: "back", label: t("events.plan.back"), onPress: back }}
        trailing={
          plan ? { label: t("events.plan.share"), onPress: () => setSharing(true) } : undefined
        }
      />
      <ScrollView contentContainerStyle={{ padding: theme.space[4], gap: theme.space[3] }}>
        {error ? (
          <>
            <Banner tone="danger" message={t("events.plan.error")} />
            <Button
              label={t("events.plan.retry")}
              variant="secondary"
              onPress={() => void load()}
            />
          </>
        ) : null}
        {!plan && !error ? <Skeleton height={theme.size.touchMin * 6} /> : null}
        {plan ? (
          <>
            <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
              {[planSummary(plan, t), isAdmin ? t("events.plan.tapToEdit") : null]
                .filter(Boolean)
                .join(" · ")}
            </Text>
            {notice ? <Banner tone="info" message={notice} /> : null}
            {saveError ? <Banner tone="danger" message={t("events.plan.saveError")} /> : null}
            <View
              accessibilityRole="list"
              style={{
                backgroundColor: theme.colors.surface,
                borderRadius: theme.radius.md,
                paddingHorizontal: theme.space[4],
                paddingVertical: theme.space[1],
              }}
            >
              {shown.map(rowView)}
              {folded.length ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={foldLabel()}
                  accessibilityHint={t("events.plan.foldHint")}
                  onPress={() => setExpanded(true)}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: theme.space[2],
                    minHeight: theme.size.touchMin,
                    borderTopWidth: 1,
                    borderTopColor: theme.colors.line,
                  }}
                >
                  <Text style={{ ...theme.text.body, flex: 1, color: theme.colors.inkMuted }}>
                    {foldLabel()}
                  </Text>
                  <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>›</Text>
                </Pressable>
              ) : null}
            </View>
            {plan.series.next_series_id ? (
              <Button
                size="lg"
                variant="soft"
                label={t("events.plan.openNext", { year: nextYear })}
                onPress={() => router.push(`/club/series/${plan.series.next_series_id}` as Href)}
              />
            ) : isAdmin && bounded ? (
              <Button
                size="lg"
                variant="soft"
                label={t("events.plan.copyNext", { year: nextYear })}
                disabled={busy || changedCount > 0}
                onPress={() => setCopying(true)}
              />
            ) : null}
          </>
        ) : null}
      </ScrollView>
      {isAdmin && changedCount > 0 ? (
        <BottomActionBar
          hint={t("events.plan.saveHint", { count: changedCount })}
          actions={[
            {
              label: t("events.plan.save", { count: changedCount }),
              onPress: () => void save(),
              disabled: busy,
            },
          ]}
        />
      ) : null}
      <PlanRowSheet
        row={editingRow}
        places={places}
        isGolf={isGolf}
        onClose={() => setEditing(null)}
        onApply={(next) => {
          if (plan && editing) setDraft((d) => withRowDraft(plan, d, editing, next, tz));
          setEditing(null);
        }}
        onOff={() => {
          if (plan && editing)
            setDraft((d) => withRowDraft(plan, d, editing, { cancel: true }, tz));
          setEditing(null);
        }}
        onRevert={() => {
          if (plan && editing) setDraft((d) => withRowDraft(plan, d, editing, null, tz));
          setEditing(null);
        }}
      />
      <BottomSheet
        visible={sharing}
        title={t("events.plan.shareTitle")}
        closeLabel={t("events.plan.close")}
        onClose={() => setSharing(false)}
      >
        {plan ? (
          <ShareActions
            title={planTitle(plan, t)}
            buildText={buildText}
            buildCard={canRenderCardImage ? buildCard : undefined}
          />
        ) : null}
      </BottomSheet>
      <BottomSheet
        visible={copying}
        title={t("events.plan.copyTitle", { year: nextYear })}
        closeLabel={t("events.plan.close")}
        onClose={() => setCopying(false)}
      >
        <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
          {t("events.plan.copyHint", { year: nextYear })}
        </Text>
        {carryList.length ? (
          <View accessibilityRole="radiogroup" style={{ gap: theme.space[2] }}>
            {[
              { value: true, label: t("events.plan.carryYes"), hint: carryList.join(", ") },
              {
                value: false,
                label: t("events.plan.carryNo"),
                hint: plan?.series.place_name
                  ? t("events.plan.basePlace", { name: plan.series.place_name })
                  : "",
              },
            ].map((o) => (
              <Pressable
                key={String(o.value)}
                accessibilityRole="radio"
                accessibilityState={{ checked: carry === o.value }}
                aria-checked={carry === o.value}
                accessibilityLabel={[o.label, o.hint].filter(Boolean).join(", ")}
                onPress={() => setCarry(o.value)}
                style={{
                  minHeight: theme.size.touchMin,
                  padding: theme.space[3],
                  borderRadius: theme.radius.md,
                  borderWidth: 1,
                  borderColor: carry === o.value ? theme.colors.brand : theme.colors.line,
                  backgroundColor:
                    carry === o.value ? theme.colors.brandSoft : theme.colors.surface,
                  gap: theme.space[1],
                }}
              >
                <Text style={{ ...theme.text.bodyStrong, color: theme.colors.ink }}>{o.label}</Text>
                {o.hint ? (
                  <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
                    {o.hint}
                  </Text>
                ) : null}
              </Pressable>
            ))}
          </View>
        ) : null}
        <Button
          size="lg"
          label={t("events.plan.copyConfirm", { year: nextYear })}
          disabled={busy}
          onPress={() => void copyNext()}
        />
      </BottomSheet>
    </View>
  );
}
