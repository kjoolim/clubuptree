import { HOLE_PAR_OPTIONS, type CourseHoleSource } from "@clubuptree/core";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, TextInput, View } from "react-native";

import { goBackOrReplace } from "../../../lib/navigation";
import { Badge } from "../../../ui/Badge";
import { Banner } from "../../../ui/Banner";
import { BottomActionBar } from "../../../ui/BottomActionBar";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { EmptyState } from "../../../ui/EmptyState";
import { ScrollScreen } from "../../../ui/ScrollScreen";
import { SegmentedControl } from "../../../ui/SegmentedControl";
import { Skeleton } from "../../../ui/Skeleton";
import { useTheme } from "../../../ui/theme";
import { useClubStore } from "../../club/clubStore";
import { getGolfRound, type GolfRoundRow } from "../../matches/api";
import {
  getCourseHolesDetail,
  getGolfCourseMeta,
  upsertClubCourseOverride,
  type GolfCourseMeta,
  type GolfVenue,
} from "../api";
import { GolfVenueSheet } from "../components/GolfVenueSheet";
import {
  canSaveCourseSetup,
  courseSetupParTotal,
  courseSetupSavePayload,
  initCourseSetupDraft,
  setHoleHandicap,
  setHolePar,
  type CourseSetupDraft,
} from "../courseSetupView";
import { venueRegion, type GolfVenuePick } from "../venueView";

type CourseSlot = "front" | "back";

type LoadedCourse = {
  meta: GolfCourseMeta;
  draft: CourseSetupDraft;
};

/**
 * CLU-203 CourseSetup — 코스 홀 파·핸디 편집.
 * 저장 = upsert_club_course_override (마스터와 다르면 제안).
 * FR-B10·B29, 0105/0106 RPC.
 */
export function CourseSetupScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const params = useLocalSearchParams<{
    courseId?: string;
    matchId?: string;
    clubId?: string;
  }>();
  const activeClubId = useClubStore((s) => s.activeClubId);
  const clubs = useClubStore((s) => s.clubs);
  const clubId = params.clubId ?? activeClubId;
  const club = clubs.find((c) => c.id === clubId);
  const isAdmin = club?.role === "owner" || club?.role === "admin";

  const [slot, setSlot] = useState<CourseSlot>("front");
  const [front, setFront] = useState<LoadedCourse | null>(null);
  const [back, setBack] = useState<LoadedCourse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [saved, setSaved] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [emptyVenue, setEmptyVenue] = useState<GolfVenue | null>(null);
  /** CLU-207: 저장한 코스와 경기 코스가 다른지 */
  const [matchRound, setMatchRound] = useState<GolfRoundRow | null>(null);

  const fallbackHref = (params.matchId ? `/match/${params.matchId}` : "/club") as Href;

  const loadCourse = useCallback(
    async (courseId: string): Promise<LoadedCourse | null> => {
      const [meta, detail] = await Promise.all([
        getGolfCourseMeta(courseId),
        getCourseHolesDetail(courseId, clubId),
      ]);
      if (!meta) return null;
      const draft = initCourseSetupDraft({
        holes: detail?.holes ?? meta.holes,
        holePars: detail?.hole_pars ?? meta.holePars,
        holeHandicaps: detail?.hole_handicaps ?? null,
        source: detail?.source,
      });
      return { meta, draft };
    },
    [clubId],
  );

  const reload = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    setSaved(false);
    setEmptyVenue(null);
    setMatchRound(null);
    try {
      let round: GolfRoundRow | null = null;
      if (params.matchId) {
        round = await getGolfRound(params.matchId);
        setMatchRound(round);
      }
      if (params.courseId) {
        const one = await loadCourse(params.courseId);
        setFront(one);
        setBack(null);
        setSlot("front");
        return;
      }
      if (params.matchId) {
        if (!round) {
          setFront(null);
          setBack(null);
          return;
        }
        const frontId = round.front_course_id;
        const backId = round.back_course_id;
        const [f, b] = await Promise.all([
          frontId ? loadCourse(frontId) : Promise.resolve(null),
          backId && backId !== frontId ? loadCourse(backId) : Promise.resolve(null),
        ]);
        setFront(f);
        setBack(b);
        setSlot("front");
        // 라운드에 코스 연결이 없으면 검색으로 고르게
        if (!f && !b) setSheetOpen(true);
        return;
      }
      setFront(null);
      setBack(null);
      setSheetOpen(true);
    } catch {
      setLoadError(true);
      setFront(null);
      setBack(null);
    } finally {
      setLoading(false);
    }
  }, [params.courseId, params.matchId, loadCourse]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const current = slot === "back" && back ? back : front;
  const hasTwo = !!front && !!back;
  const matchCourseIds = [matchRound?.front_course_id, matchRound?.back_course_id].filter(
    (x): x is string => !!x,
  );
  const courseMismatch =
    !!params.matchId &&
    !!current &&
    (matchCourseIds.length === 0 || !matchCourseIds.includes(current.meta.id));

  const sourceBadge = useMemo(() => {
    const source: CourseHoleSource = current?.draft.source ?? "master_unverified";
    return t(`courseSetup.source.${source}`);
  }, [current?.draft.source, t]);

  function updateDraft(next: CourseSetupDraft) {
    if (slot === "back" && back) setBack({ ...back, draft: next });
    else if (front) setFront({ ...front, draft: next });
  }

  async function onSave() {
    if (!clubId || !isAdmin || !current) return;
    if (!canSaveCourseSetup(current.draft)) return;
    setSaving(true);
    setSaveError(false);
    setSaved(false);
    try {
      const payload = courseSetupSavePayload(current.draft);
      await upsertClubCourseOverride({
        clubId,
        courseId: current.meta.id,
        holePars: payload.holePars,
        holeHandicaps: payload.holeHandicaps,
        par: payload.par,
      });
      const refreshed = await loadCourse(current.meta.id);
      if (slot === "back") setBack(refreshed);
      else setFront(refreshed);
      setSaved(true);
    } catch {
      setSaveError(true);
    } finally {
      setSaving(false);
    }
  }

  function onVenuePick(pick: GolfVenuePick) {
    setSheetOpen(false);
    setEmptyVenue(null);
    if (pick.venue.courses.length === 0) {
      setEmptyVenue(pick.venue);
      return;
    }
    const course = pick.front ?? pick.venue.courses[0];
    if (!course) {
      setEmptyVenue(pick.venue);
      return;
    }
    void (async () => {
      setLoading(true);
      try {
        const loaded = await loadCourse(course.id);
        if (slot === "back" && front) setBack(loaded);
        else {
          setFront(loaded);
          if (pick.back && pick.back.id !== course.id) {
            const b = await loadCourse(pick.back.id);
            setBack(b);
          } else if (!pick.back) {
            setBack(null);
          }
        }
      } catch {
        setLoadError(true);
      } finally {
        setLoading(false);
      }
    })();
  }

  function goRegister(venue: GolfVenue) {
    router.push(`/golf/venues/${venue.id}/courses` as Href);
  }

  if (!clubId) {
    return (
      <ScrollScreen
        title={t("courseSetup.title")}
        backLabel={t("courseSetup.back")}
        fallbackHref="/club"
      >
        <EmptyState
          message={t("courseSetup.noClub")}
          actionLabel={t("courseSetup.back")}
          onAction={() => goBackOrReplace("/club")}
        />
      </ScrollScreen>
    );
  }

  if (!isAdmin) {
    return (
      <ScrollScreen
        title={t("courseSetup.title")}
        backLabel={t("courseSetup.back")}
        fallbackHref={fallbackHref}
      >
        <EmptyState
          message={t("courseSetup.adminOnly")}
          actionLabel={t("courseSetup.back")}
          onAction={() => goBackOrReplace(fallbackHref)}
        />
      </ScrollScreen>
    );
  }

  return (
    <>
      <ScrollScreen
        title={t("courseSetup.title")}
        backLabel={t("courseSetup.back")}
        fallbackHref={fallbackHref}
        footer={
          current && !loading ? (
            <BottomActionBar
              hint={
                saved
                  ? t("courseSetup.saved")
                  : saveError
                    ? t("courseSetup.saveError")
                    : t("courseSetup.saveHint")
              }
              actions={[
                {
                  label: t("courseSetup.save"),
                  onPress: () => void onSave(),
                  disabled: saving || !canSaveCourseSetup(current.draft),
                },
              ]}
            />
          ) : undefined
        }
      >
        {loadError ? <Banner tone="danger" message={t("courseSetup.loadError")} /> : null}
        {courseMismatch ? (
          <Banner
            tone="warning"
            message={
              matchCourseIds.length === 0
                ? t("courseSetup.matchCourseMissing")
                : t("courseSetup.matchCourseMismatch")
            }
          />
        ) : null}
        {saved && params.matchId && !courseMismatch ? (
          <Banner tone="info" message={t("courseSetup.savedReturnMatch")} />
        ) : null}

        <Button
          label={t("courseSetup.pickVenue")}
          variant="secondary"
          onPress={() => setSheetOpen(true)}
        />

        {emptyVenue ? (
          <Card>
            <Text style={{ ...theme.text.body, color: theme.colors.ink }}>
              {t("courseSetup.noCourses", { name: emptyVenue.name })}
            </Text>
            {venueRegion(emptyVenue) ? (
              <Text
                style={{
                  ...theme.text.caption,
                  color: theme.colors.inkMuted,
                  marginTop: theme.space[2],
                }}
              >
                {venueRegion(emptyVenue)}
              </Text>
            ) : null}
            <View style={{ marginTop: theme.space[3] }}>
              <Button
                label={t("courseSetup.registerCourses")}
                onPress={() => goRegister(emptyVenue)}
              />
            </View>
          </Card>
        ) : null}

        {loading ? (
          <View style={{ gap: theme.space[3] }}>
            <Skeleton height={theme.size.buttonLg} accessibilityLabel={t("courseSetup.loading")} />
            <Skeleton
              height={theme.size.buttonLg * 3}
              accessibilityLabel={t("courseSetup.loading")}
            />
          </View>
        ) : null}

        {!loading && !current && !emptyVenue ? (
          <EmptyState
            message={t("courseSetup.pickHint")}
            actionLabel={t("courseSetup.pickVenue")}
            onAction={() => setSheetOpen(true)}
          />
        ) : null}

        {current && !loading ? (
          <View style={{ gap: theme.space[3] }}>
            {hasTwo ? (
              <SegmentedControl
                accessibilityLabel={t("courseSetup.slotLabel")}
                value={slot}
                onChange={(v) => setSlot(v as CourseSlot)}
                options={[
                  {
                    value: "front",
                    label: front?.meta.name ?? t("courseSetup.slotFront"),
                  },
                  {
                    value: "back",
                    label: back?.meta.name ?? t("courseSetup.slotBack"),
                  },
                ]}
              />
            ) : null}

            <Card>
              <View
                style={{
                  flexDirection: "row",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: theme.space[2],
                }}
              >
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text
                    accessibilityRole="header"
                    style={{ ...theme.text.heading, color: theme.colors.ink }}
                  >
                    {current.meta.venueName}
                  </Text>
                  <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
                    {t("courseSetup.courseMeta", {
                      course: current.meta.name,
                      holes: current.draft.holes,
                      par: courseSetupParTotal(current.draft),
                    })}
                  </Text>
                </View>
                <Badge label={sourceBadge} variant="brand-soft" />
              </View>
            </Card>

            <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
              {t("courseSetup.parHint")}
            </Text>

            {current.draft.holePars.map((par, i) => (
              <View
                key={`par-${i}`}
                style={{
                  gap: theme.space[2],
                  paddingVertical: theme.space[2],
                  borderBottomWidth: 1,
                  borderBottomColor: theme.colors.line,
                }}
              >
                <Text style={{ ...theme.text.label, color: theme.colors.ink }}>
                  {t("courseSetup.holeLabel", { n: i + 1 })}
                </Text>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.space[2] }}>
                  {HOLE_PAR_OPTIONS.map((v) => (
                    <Pressable
                      key={v}
                      accessibilityRole="button"
                      accessibilityState={{ selected: par === v }}
                      accessibilityLabel={t("courseSetup.parChip", { n: i + 1, par: v })}
                      onPress={() => updateDraft(setHolePar(current.draft, i, v))}
                      style={{
                        minHeight: theme.size.touchMin,
                        minWidth: theme.size.touchMin,
                        alignItems: "center",
                        justifyContent: "center",
                        borderRadius: theme.radius.sm,
                        backgroundColor:
                          par === v ? theme.colors.brandSoft : theme.colors.surfaceAlt,
                      }}
                    >
                      <Text
                        style={{
                          ...theme.text.label,
                          color: par === v ? theme.colors.brandText : theme.colors.ink,
                        }}
                      >
                        {v}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                <View style={{ flexDirection: "row", alignItems: "center", gap: theme.space[2] }}>
                  <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
                    {t("courseSetup.handicapLabel")}
                  </Text>
                  <TextInput
                    accessibilityLabel={t("courseSetup.handicapInput", { n: i + 1 })}
                    value={
                      current.draft.holeHandicaps[i] != null
                        ? String(current.draft.holeHandicaps[i])
                        : ""
                    }
                    onChangeText={(raw) => {
                      const digits = raw.replace(/\D/g, "");
                      if (!digits) {
                        updateDraft(setHoleHandicap(current.draft, i, null));
                        return;
                      }
                      const n = Number(digits);
                      updateDraft(setHoleHandicap(current.draft, i, n));
                    }}
                    keyboardType="number-pad"
                    maxLength={2}
                    placeholder={t("courseSetup.handicapPlaceholder")}
                    placeholderTextColor={theme.colors.inkMuted}
                    style={{
                      minHeight: theme.size.touchMin,
                      minWidth: theme.size.touchMin * 1.5,
                      borderWidth: 1,
                      borderColor: theme.colors.lineStrong,
                      borderRadius: theme.radius.sm,
                      paddingHorizontal: theme.space[3],
                      ...theme.text.body,
                      color: theme.colors.ink,
                    }}
                  />
                </View>
              </View>
            ))}
          </View>
        ) : null}
      </ScrollScreen>

      <GolfVenueSheet
        visible={sheetOpen}
        clubId={clubId}
        initialKind="field"
        onClose={() => setSheetOpen(false)}
        onPick={onVenuePick}
      />
    </>
  );
}
