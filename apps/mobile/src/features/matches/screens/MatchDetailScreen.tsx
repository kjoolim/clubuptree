import { router, useFocusEffect, useLocalSearchParams, type Href } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, TextInput, View } from "react-native";

import { useAuth } from "../../../lib/auth/AuthContext";
import {
  deviceTimeZone,
  formatDateLabel,
  formatDateTimeLabel,
  utcToZoned,
} from "../../../lib/datetime";
import { Badge } from "../../../ui/Badge";
import { Banner } from "../../../ui/Banner";
import { BottomActionBar } from "../../../ui/BottomActionBar";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { ScrollScreen } from "../../../ui/ScrollScreen";
import { SectionLabel } from "../../../ui/SectionLabel";
import { SegmentedControl } from "../../../ui/SegmentedControl";
import { useTheme } from "../../../ui/theme";
import { fontFamily, tabularNums } from "../../../ui/tokens";
import { listClubMembers } from "../../club/membersApi";
import { useClubStore } from "../../club/clubStore";
import { GolfVenueSheet } from "../../golfVenues/components/GolfVenueSheet";
import type { GolfVenuePick } from "../../golfVenues/venueView";
import {
  confirmMatch,
  disputeMatch,
  editConfirmedMatch,
  editGolfScores,
  getCourseHolePars,
  getGolfRound,
  getMatch,
  getOpenDispute,
  listGolfScores,
  listJokguSets,
  listMatchParticipants,
  listMyGolfScoreEntryLogs,
  setGolfRoundCourses,
  voidMatch,
  type GolfRoundRow,
  type GolfScoreEntryLog,
  type GolfScoreRow,
  type JokguSet,
  type MatchParticipant,
  type MatchRow,
} from "../api";
import { ScorecardTable } from "../components/ScorecardTable";
import { golfKindLabel, golfRoundTitle, golfScoreLines } from "../matchDetailView";
import {
  golfRoundNeedsCoursePick,
  resolveDisplayHolePars,
  scorecardPlayersForSegment,
  summaryLine,
} from "../scorecardView";

export function MatchDetailScreen() {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const clubs = useClubStore((s) => s.clubs);
  const [match, setMatch] = useState<MatchRow | null>(null);
  const [parts, setParts] = useState<MatchParticipant[]>([]);
  const [sets, setSets] = useState<JokguSet[]>([]);
  const [golfRound, setGolfRound] = useState<GolfRoundRow | null>(null);
  const [golfScores, setGolfScores] = useState<GolfScoreRow[]>([]);
  const [holePars, setHolePars] = useState<number[] | null>(null);
  const [courseNames, setCourseNames] = useState<{ out: string | null; in: string | null }>({
    out: null,
    in: null,
  });
  const [names, setNames] = useState<Record<string, string>>({});
  const [reason, setReason] = useState("");
  const [showDispute, setShowDispute] = useState(false);
  const [mode, setMode] = useState<"none" | "edit" | "void" | "scorecard">("none");
  const [set1, setSet1] = useState("");
  const [set2, setSet2] = useState("");
  /** 경기 본체 로드 실패 시에만 (내용 없으면 전체 배너) */
  const [loadError, setLoadError] = useState(false);
  /** 확인·수정·무효 등 쓰기 실패 */
  const [actionError, setActionError] = useState(false);
  /** 코스 파·이름 부가 조회 실패 — 스코어는 유지 */
  const [courseParsError, setCourseParsError] = useState(false);
  /** 회원 이름 부가 조회 실패 */
  const [membersError, setMembersError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [openDisputeId, setOpenDisputeId] = useState<string | null>(null);
  /** CLU-179: 내 스코어 | 같은 조 */
  const [scoreSegment, setScoreSegment] = useState<"mine" | "group">("mine");
  /** CLU-183: ○○님이 입력함 */
  const [entryLogs, setEntryLogs] = useState<GolfScoreEntryLog[]>([]);
  /** CLU-207: 골프장·OUT/IN 코스 고르기 */
  const [courseSheetOpen, setCourseSheetOpen] = useState(false);
  const [coursePickError, setCoursePickError] = useState(false);

  const club = clubs.find((c) => c.id === match?.club_id);
  const isAdmin = club?.role === "owner" || club?.role === "admin";
  const isGolf = match?.sport === "golf";
  const locale = i18n.language ?? "ko";
  const tz = deviceTimeZone();

  const reload = useCallback(async () => {
    if (!id) return;
    setLoadError(false);
    setActionError(false);
    setCourseParsError(false);
    setMembersError(false);

    const m = await getMatch(id);
    const golf = m.sport === "golf";
    // 핵심 경기 데이터와 부가 조회를 분리 — 코스 파·이름 실패가 전체 배너를 띄우지 않게 (운영 피드백 D)
    const [p, s, d, round, scores, logs] = await Promise.all([
      listMatchParticipants(id),
      golf ? Promise.resolve([] as JokguSet[]) : listJokguSets(id),
      getOpenDispute(id),
      golf ? getGolfRound(id) : Promise.resolve(null),
      golf ? listGolfScores(id) : Promise.resolve([] as GolfScoreRow[]),
      golf
        ? listMyGolfScoreEntryLogs(id).catch(() => [] as GolfScoreEntryLog[])
        : Promise.resolve([] as GolfScoreEntryLog[]),
    ]);
    setMatch(m);
    setParts(p);
    setSets(s);
    setOpenDisputeId(d?.id ?? null);
    setGolfRound(round);
    setGolfScores(scores);
    setEntryLogs(logs);

    try {
      const members = await listClubMembers(m.club_id);
      setNames(Object.fromEntries(members.map((x) => [x.user_id, x.name])));
    } catch {
      setMembersError(true);
    }

    if (round) {
      const holes = (round.holes === 9 ? 9 : 18) as 9 | 18;
      try {
        // 스냅샷 우선. 이름·폴백 파는 get_course_holes(RPC) (CLU-179)
        const pars = await getCourseHolePars(
          round.front_course_id,
          round.back_course_id,
          m.club_id,
        );
        setHolePars(resolveDisplayHolePars(holes, round.hole_pars, pars.front, pars.back));
        setCourseNames({ out: pars.frontName ?? null, in: pars.backName ?? null });
      } catch {
        setHolePars(resolveDisplayHolePars(holes, round.hole_pars, null, null));
        setCourseNames({ out: null, in: null });
        setCourseParsError(true);
      }
    } else {
      setHolePars(null);
      setCourseNames({ out: null, in: null });
    }

    const first = s[0];
    const second = s[1];
    if (first && second) {
      setSet1(`${first.side1}-${first.side2}`);
      setSet2(`${second.side1}-${second.side2}`);
    }
  }, [id]);

  // 코스 홀 화면에서 돌아오면 스택이 상세를 유지하므로 포커스마다 다시 조회 (CLU-207)
  useFocusEffect(
    useCallback(() => {
      let alive = true;
      void reload().catch(() => {
        if (alive) setLoadError(true);
      });
      return () => {
        alive = false;
      };
    }, [reload]),
  );

  const mySide = useMemo(
    () => parts.find((p) => p.user_id === user?.id)?.side ?? null,
    [parts, user?.id],
  );
  const enteredSide = useMemo(
    () => parts.find((p) => p.user_id === match?.entered_by)?.side ?? null,
    [parts, match?.entered_by],
  );
  const canConfirm =
    match?.status === "pending" &&
    mySide != null &&
    match.entered_by !== user?.id &&
    (enteredSide == null || mySide !== enteredSide);

  const side1 = parts.filter((p) => p.side === 1);
  const side2 = parts.filter((p) => p.side === 2);
  const wins1 = sets.filter((s) => s.side1 > s.side2).length;
  const wins2 = sets.filter((s) => s.side2 > s.side1).length;
  const playedLabel = match ? formatDateTimeLabel(match.played_at, tz, locale) : "";
  const tr = (key: string, opts?: Record<string, unknown>) => t(key, opts ?? {});
  const golfLines =
    golfRound != null
      ? golfScoreLines(golfScores, { me: user?.id, names, par: golfRound.par, t: tr })
      : [];
  const hasHoleScores = golfScores.some((s) => (s.hole_scores?.length ?? 0) > 0);
  const canEditScorecard =
    isGolf &&
    match != null &&
    ((match.status === "pending" &&
      (match.entered_by === user?.id || parts.some((p) => p.user_id === user?.id))) ||
      (match.status === "confirmed" && isAdmin));

  function parseSet(raw: string): { s1: number; s2: number } | null {
    const m = raw.trim().match(/^(\d+)\s*[-:]\s*(\d+)$/);
    if (!m) return null;
    return { s1: Number(m[1]), s2: Number(m[2]) };
  }

  async function onConfirm() {
    if (!id) return;
    setBusy(true);
    setActionError(false);
    try {
      await confirmMatch(id);
      await reload();
    } catch {
      setActionError(true);
    } finally {
      setBusy(false);
    }
  }

  async function onDispute() {
    if (!id || !reason.trim()) return;
    setBusy(true);
    setActionError(false);
    try {
      await disputeMatch(id, reason.trim());
      setShowDispute(false);
      await reload();
    } catch {
      setActionError(true);
    } finally {
      setBusy(false);
    }
  }

  async function onSaveEdit() {
    if (!id || !reason.trim()) return;
    const a = parseSet(set1);
    const b = parseSet(set2);
    if (!a || !b) {
      setActionError(true);
      return;
    }
    setBusy(true);
    setActionError(false);
    try {
      await editConfirmedMatch(id, { sets: [a, b] }, reason.trim());
      setMode("none");
      setReason("");
      await reload();
    } catch {
      setActionError(true);
    } finally {
      setBusy(false);
    }
  }

  async function onVoid() {
    if (!id || !reason.trim()) return;
    setBusy(true);
    setActionError(false);
    try {
      await voidMatch(id, reason.trim());
      setMode("none");
      setReason("");
      await reload();
    } catch {
      setActionError(true);
    } finally {
      setBusy(false);
    }
  }

  async function onSaveScorecard() {
    if (!id || !golfRound) return;
    if (match?.status === "confirmed" && !reason.trim()) {
      setActionError(true);
      return;
    }
    const payload = golfScores.map((s) => ({
      user_id: s.user_id,
      gross: s.gross,
      ...(s.hole_scores?.length ? { hole_scores: s.hole_scores } : {}),
      ...(s.mulligans_used != null ? { mulligans_used: s.mulligans_used } : {}),
    }));
    setBusy(true);
    setActionError(false);
    try {
      await editGolfScores(id, payload, match?.status === "confirmed" ? reason.trim() : null);
      setMode("none");
      setReason("");
      await reload();
    } catch {
      setActionError(true);
    } finally {
      setBusy(false);
    }
  }

  function enterMode(next: "edit" | "void" | "scorecard") {
    setActionError(false);
    setMode(next);
  }

  async function onCoursePick(pick: GolfVenuePick) {
    setCourseSheetOpen(false);
    if (!id || !golfRound) return;
    const frontId = pick.front?.id ?? null;
    const backId = pick.back?.id ?? null;
    if (!frontId) {
      setCoursePickError(true);
      return;
    }
    if (golfRound.holes === 18 && !backId) {
      setCoursePickError(true);
      return;
    }
    setBusy(true);
    setCoursePickError(false);
    setActionError(false);
    try {
      await setGolfRoundCourses({
        matchId: id,
        venueId: pick.venue.id,
        frontCourseId: frontId,
        backCourseId: golfRound.holes === 18 ? backId : null,
      });
      await reload();
    } catch {
      setCoursePickError(true);
    } finally {
      setBusy(false);
    }
  }

  const statusLabel =
    match?.status === "pending"
      ? t("record.waitingNoAuto")
      : match?.status === "confirmed"
        ? t("record.confirmed")
        : match?.status === "disputed"
          ? t("record.disputed")
          : match?.status === "void"
            ? t("match.dispute.voided")
            : (match?.status ?? "");

  const statusBadgeKey =
    match?.status === "pending"
      ? "match.detail.badge.pending"
      : match?.status === "confirmed"
        ? "match.detail.badge.confirmed"
        : match?.status === "disputed"
          ? "match.detail.badge.disputed"
          : match?.status === "void"
            ? "match.detail.badge.void"
            : null;

  const myGolf = golfScores.find((s) => s.user_id === user?.id) ?? golfScores[0];
  const myHoleScores =
    myGolf?.hole_scores && myGolf.hole_scores.length > 0 ? myGolf.hole_scores : null;
  const mySummary = myHoleScores && holePars ? summaryLine(myHoleScores, holePars) : null;
  const myLine = golfLines.find((l) => l.userId === (user?.id ?? myGolf?.user_id));
  const dateShort = match ? formatDateLabel(utcToZoned(match.played_at, tz).date, locale) : "";

  // 골프 스코어카드 수정은 본문 버튼(목업). 족구·확인·무효만 하단 바.
  const footer =
    canConfirm && !showDispute && mode === "none" ? (
      <BottomActionBar
        actions={[
          { label: t("record.confirm"), onPress: () => void onConfirm(), variant: "primary" },
          {
            label: t("record.dispute"),
            onPress: () => setShowDispute(true),
            variant: "danger-text",
          },
        ]}
      />
    ) : isAdmin && match?.status === "confirmed" && mode === "none" && !showDispute && !isGolf ? (
      <BottomActionBar
        actions={[
          { label: t("match.detail.edit"), onPress: () => enterMode("edit"), variant: "secondary" },
          {
            label: t("match.detail.void"),
            onPress: () => enterMode("void"),
            variant: "danger-text",
          },
        ]}
      />
    ) : isAdmin && match?.status === "confirmed" && mode === "none" && !showDispute && isGolf ? (
      <BottomActionBar
        actions={[
          {
            label: t("match.detail.void"),
            onPress: () => enterMode("void"),
            variant: "danger-text",
          },
        ]}
      />
    ) : null;

  if (!match) {
    return (
      <ScrollScreen
        title={t("match.detail.title")}
        backLabel={t("match.detail.back")}
        fallbackHref="/record"
      >
        {loadError ? <Banner tone="danger" message={t("match.detail.error")} /> : null}
      </ScrollScreen>
    );
  }

  const allScorecardPlayers =
    golfRound != null
      ? golfScores
          .filter((s) => (s.hole_scores?.length ?? 0) > 0)
          .map((s) => ({
            userId: s.user_id,
            name:
              s.user_id === user?.id
                ? t("record.me")
                : (names[s.user_id] ?? t("record.unknownMember")),
            holeScores: s.hole_scores!,
          }))
      : [];
  const scorecardPlayers = scorecardPlayersForSegment(allScorecardPlayers, scoreSegment, user?.id);
  const needsCoursePick = isGolf && golfRound != null && golfRoundNeedsCoursePick(golfRound);
  const canPickCourse =
    needsCoursePick && match.status !== "void" && (isAdmin || match.entered_by === user?.id);
  const showHoleParsMissing =
    isGolf && golfRound != null && !needsCoursePick && !courseParsError && holePars == null;

  return (
    <>
      <ScrollScreen
        title={t("match.detail.title")}
        backLabel={t("match.detail.back")}
        fallbackHref="/record"
        trailing={
          isGolf && canEditScorecard && hasHoleScores && mode === "none" && !showDispute
            ? {
                label: t("match.detail.editShort"),
                onPress: () => enterMode("scorecard"),
                accessibilityLabel: t("match.detail.editScorecard"),
              }
            : undefined
        }
        footer={
          <>
            {footer}
            {busy ? (
              <Text
                style={{
                  textAlign: "center",
                  color: theme.colors.inkMuted,
                  padding: theme.space[2],
                }}
              >
                …
              </Text>
            ) : null}
          </>
        }
      >
        {actionError ? <Banner tone="danger" message={t("match.detail.actionError")} /> : null}
        {coursePickError ? (
          <Banner tone="danger" message={t("match.detail.coursePickError")} />
        ) : null}
        {courseParsError ? (
          <Banner tone="warning" message={t("match.detail.courseParsError")} />
        ) : null}
        {canPickCourse ? (
          <View style={{ gap: theme.space[2] }}>
            <Banner tone="warning" message={t("match.detail.courseMissing")} />
            <Button
              label={t("match.detail.pickCourse")}
              variant="secondary"
              onPress={() => {
                setCoursePickError(false);
                setCourseSheetOpen(true);
              }}
            />
          </View>
        ) : needsCoursePick ? (
          <Banner tone="warning" message={t("match.detail.courseMissingMember")} />
        ) : null}
        {showHoleParsMissing ? (
          isAdmin ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("match.detail.holeParsMissingAdminAction")}
              onPress={() => {
                const courseId = golfRound?.front_course_id ?? golfRound?.back_course_id;
                const q = new URLSearchParams();
                q.set("matchId", String(id));
                if (match?.club_id) q.set("clubId", match.club_id);
                if (courseId) q.set("courseId", courseId);
                router.push(`/club/course-setup?${q.toString()}` as Href);
              }}
            >
              <Banner
                tone="warning"
                accessible={false}
                message={t("match.detail.holeParsMissingAdmin")}
              />
            </Pressable>
          ) : (
            <Banner tone="warning" message={t("match.detail.holeParsMissingMember")} />
          )
        ) : null}
        {membersError ? <Banner tone="warning" message={t("match.detail.membersError")} /> : null}

        {isGolf ? (
          <View style={{ gap: theme.space[3] }}>
            <Card emphasized accessibilityLabel={t("match.detail.roundSummary")}>
              <View
                style={{
                  flexDirection: "row",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: theme.space[2],
                }}
              >
                <SectionLabel tone="strong" uppercase={false}>
                  {golfRound
                    ? t("match.detail.metaKindDate", {
                        kind: golfKindLabel(golfRound.round_kind, tr),
                        date: dateShort,
                      })
                    : dateShort}
                </SectionLabel>
                {statusBadgeKey ? (
                  <Badge
                    label={t(statusBadgeKey)}
                    variant={match.status === "confirmed" ? "brand-soft" : "neutral"}
                  />
                ) : null}
              </View>
              {golfRound ? (
                <>
                  <Text
                    accessibilityRole="header"
                    style={{
                      fontFamily: fontFamily.bold,
                      fontSize: 20,
                      lineHeight: 28,
                      letterSpacing: -0.3,
                      color: theme.colors.ink,
                      marginTop: theme.space[2],
                    }}
                  >
                    {golfRound.course_name}
                  </Text>
                  <Text
                    style={{
                      ...theme.text.caption,
                      color: theme.colors.inkMuted,
                      marginTop: 2,
                    }}
                  >
                    {golfRoundTitle(golfRound, tr)}
                  </Text>
                </>
              ) : (
                <Text
                  style={{
                    fontFamily: fontFamily.semibold,
                    color: theme.colors.ink,
                    marginTop: theme.space[2],
                  }}
                >
                  {t("record.golfRow")}
                </Text>
              )}
              {myLine ? (
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "flex-end",
                    gap: theme.space[4],
                    marginTop: theme.space[4],
                    flexWrap: "wrap",
                  }}
                >
                  <View>
                    <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
                      {t("match.detail.meScoreLabel")}
                    </Text>
                    <Text
                      accessibilityLabel={
                        hasHoleScores
                          ? t("match.detail.golfScoreLabel", {
                              name: myLine.name,
                              gross: myLine.gross,
                              vsPar: myLine.vsPar,
                            })
                          : undefined
                      }
                      style={{
                        fontFamily: fontFamily.bold,
                        fontSize: 44,
                        lineHeight: 48,
                        letterSpacing: -0.5,
                        color: theme.colors.ink,
                        ...tabularNums,
                      }}
                    >
                      {myLine.gross}
                      <Text
                        style={{
                          fontFamily: fontFamily.semibold,
                          fontSize: 18,
                          color: theme.colors.inkMuted,
                        }}
                      >
                        {` ${myLine.vsPar}`}
                      </Text>
                    </Text>
                  </View>
                  {mySummary ? (
                    <View
                      accessibilityRole="summary"
                      style={{
                        flexDirection: "row",
                        flexWrap: "wrap",
                        gap: theme.space[3],
                        marginBottom: theme.space[1],
                      }}
                    >
                      {(
                        [
                          ["statBirdie", mySummary.birdies],
                          ["statPar", mySummary.pars],
                          ["statBogey", mySummary.bogeys],
                          ["statDouble", mySummary.doubles],
                        ] as const
                      ).map(([key, n]) => (
                        <Text
                          key={key}
                          style={{
                            fontFamily: fontFamily.regular,
                            fontSize: 13,
                            color: theme.colors.ink,
                          }}
                        >
                          {t(`match.detail.${key}`)}{" "}
                          <Text style={{ fontFamily: fontFamily.bold, ...tabularNums }}>{n}</Text>
                        </Text>
                      ))}
                    </View>
                  ) : null}
                </View>
              ) : null}
              {(() => {
                const latest = entryLogs.find(
                  (l) => l.target_user_id === (user?.id ?? myGolf?.user_id),
                );
                if (!latest || latest.entered_by === user?.id) return null;
                return (
                  <Text
                    accessibilityLabel={t("match.detail.enteredBy", {
                      name: latest.entered_by_name,
                      when: formatDateTimeLabel(latest.created_at, tz, locale),
                    })}
                    style={{
                      ...theme.text.caption,
                      color: theme.colors.inkMuted,
                      marginTop: theme.space[2],
                    }}
                  >
                    {t("match.detail.enteredBy", {
                      name: latest.entered_by_name,
                      when: formatDateTimeLabel(latest.created_at, tz, locale),
                    })}
                  </Text>
                );
              })()}
              {/* 홀별 없을 때 전원 타수 줄 · 홀별 있으면 동반자만(나는 큰 숫자) */}
              <View style={{ gap: theme.space[1], marginTop: theme.space[3] }}>
                {golfLines
                  .filter((line) => !hasHoleScores || line.userId !== myLine?.userId)
                  .map((line) => (
                    <Text
                      key={line.userId}
                      accessibilityLabel={t("match.detail.golfScoreLabel", {
                        name: line.name,
                        gross: line.gross,
                        vsPar: line.vsPar,
                      })}
                      style={{ fontFamily: fontFamily.regular, color: theme.colors.ink }}
                    >
                      {t("match.detail.golfScore", {
                        name: line.name,
                        gross: line.gross,
                        vsPar: line.vsPar,
                      })}
                    </Text>
                  ))}
              </View>
            </Card>

            {hasHoleScores && golfRound ? (
              <>
                <SegmentedControl
                  accessibilityLabel={t("match.detail.scoreSegmentLabel")}
                  value={scoreSegment}
                  onChange={(v) => setScoreSegment(v as "mine" | "group")}
                  options={[
                    { value: "mine", label: t("match.detail.scoreSegmentMine") },
                    { value: "group", label: t("match.detail.scoreSegmentGroup") },
                  ]}
                />
                <ScorecardTable
                  holes={(golfRound.holes === 9 ? 9 : 18) as 9 | 18}
                  holePars={holePars}
                  players={scorecardPlayers}
                  outCourse={courseNames.out}
                  inCourse={courseNames.in}
                />
              </>
            ) : null}

            {canEditScorecard && mode === "none" && !showDispute ? (
              <View style={{ gap: theme.space[2] }}>
                {!hasHoleScores ? (
                  <Button
                    label={t("match.detail.enterHoleScores")}
                    // 확인 대기 시 하단 확인이 화면의 유일한 primary (브랜드 주 액션 1개)
                    variant={canConfirm ? "secondary" : "primary"}
                    size="lg"
                    onPress={() => router.push(`/match/${id}/holes` as Href)}
                  />
                ) : (
                  <Button
                    label={t("match.detail.editScorecard")}
                    variant="secondary"
                    size="lg"
                    onPress={() => enterMode("scorecard")}
                  />
                )}
                <Text
                  style={{
                    ...theme.text.tabLabel,
                    color: theme.colors.lineStrong,
                    textAlign: "center",
                  }}
                >
                  {t("match.detail.editHint")}
                </Text>
              </View>
            ) : null}
          </View>
        ) : (
          <View style={{ gap: theme.space[2] }}>
            <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>
              {playedLabel}
            </Text>
            <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>
              {t("match.detail.score", { a: wins1, b: wins2 })}
            </Text>
            <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>
              {t("match.detail.side", { n: 1, count: side1.length })} ·{" "}
              {t("match.detail.side", { n: 2, count: side2.length })}
            </Text>
            <View style={{ gap: theme.space[1] }}>
              {sets.map((s) => (
                <Text
                  key={s.set_no}
                  style={{ fontFamily: fontFamily.regular, color: theme.colors.ink }}
                >
                  {t("match.detail.setRow", { n: s.set_no, s1: s.side1, s2: s.side2 })}
                </Text>
              ))}
            </View>
            <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>
              {statusLabel}
            </Text>
          </View>
        )}

        {match.status === "disputed" && openDisputeId ? (
          <Pressable onPress={() => router.push(`/match/${id}/dispute` as Href)}>
            <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.brandText }}>
              {t("match.detail.openDispute")}
            </Text>
          </Pressable>
        ) : null}

        {showDispute || mode !== "none" ? (
          <View style={{ gap: theme.space[2] }}>
            {mode === "edit" ? (
              <>
                <TextInput
                  accessibilityLabel={t("match.detail.set1")}
                  value={set1}
                  onChangeText={setSet1}
                  placeholder={t("match.detail.set1")}
                  placeholderTextColor={theme.colors.inkMuted}
                  style={{
                    minHeight: theme.size.touchMin,
                    borderWidth: 1,
                    borderColor: theme.colors.lineStrong,
                    borderRadius: theme.radius.sm,
                    paddingHorizontal: theme.space[3],
                    fontFamily: fontFamily.regular,
                    color: theme.colors.ink,
                  }}
                />
                <TextInput
                  accessibilityLabel={t("match.detail.set2")}
                  value={set2}
                  onChangeText={setSet2}
                  placeholder={t("match.detail.set2")}
                  placeholderTextColor={theme.colors.inkMuted}
                  style={{
                    minHeight: theme.size.touchMin,
                    borderWidth: 1,
                    borderColor: theme.colors.lineStrong,
                    borderRadius: theme.radius.sm,
                    paddingHorizontal: theme.space[3],
                    fontFamily: fontFamily.regular,
                    color: theme.colors.ink,
                  }}
                />
              </>
            ) : null}
            {mode === "scorecard" && hasHoleScores && golfRound ? (
              <ScorecardTable
                holes={(golfRound.holes === 9 ? 9 : 18) as 9 | 18}
                holePars={holePars}
                outCourse={courseNames.out}
                inCourse={courseNames.in}
                players={golfScores
                  .filter((s) => (s.hole_scores?.length ?? 0) > 0)
                  .map((s) => ({
                    userId: s.user_id,
                    name:
                      s.user_id === user?.id
                        ? t("record.me")
                        : (names[s.user_id] ?? t("record.unknownMember")),
                    holeScores: s.hole_scores!,
                  }))}
              />
            ) : null}
            {mode === "void" ||
            mode === "edit" ||
            showDispute ||
            (mode === "scorecard" && match?.status === "confirmed") ? (
              <TextInput
                accessibilityLabel={
                  mode === "void"
                    ? t("match.detail.voidReason")
                    : mode === "scorecard" || mode === "edit"
                      ? t("match.detail.editReason")
                      : t("match.detail.reason")
                }
                value={reason}
                onChangeText={setReason}
                placeholder={
                  mode === "void"
                    ? t("match.detail.voidReason")
                    : mode === "scorecard" || mode === "edit"
                      ? t("match.detail.editReason")
                      : t("match.detail.reason")
                }
                placeholderTextColor={theme.colors.inkMuted}
                style={{
                  minHeight: theme.size.touchMin,
                  borderWidth: 1,
                  borderColor: theme.colors.lineStrong,
                  borderRadius: theme.radius.sm,
                  paddingHorizontal: theme.space[3],
                  fontFamily: fontFamily.regular,
                  color: theme.colors.ink,
                }}
              />
            ) : null}
            <BottomActionBar
              actions={
                mode === "edit"
                  ? [
                      {
                        label: t("match.detail.saveEdit"),
                        onPress: () => void onSaveEdit(),
                        variant: "primary",
                      },
                      {
                        label: t("match.detail.cancel"),
                        onPress: () => setMode("none"),
                        variant: "secondary",
                      },
                    ]
                  : mode === "scorecard"
                    ? [
                        {
                          label: t("match.detail.saveScorecard"),
                          onPress: () => void onSaveScorecard(),
                          variant: "primary",
                        },
                        {
                          label: t("match.detail.cancel"),
                          onPress: () => setMode("none"),
                          variant: "secondary",
                        },
                      ]
                    : mode === "void"
                      ? [
                          {
                            label: t("match.detail.confirmVoid"),
                            onPress: () => void onVoid(),
                            variant: "primary",
                          },
                          {
                            label: t("match.detail.cancel"),
                            onPress: () => setMode("none"),
                            variant: "secondary",
                          },
                        ]
                      : [
                          {
                            label: t("match.detail.submitDispute"),
                            onPress: () => void onDispute(),
                            variant: "primary",
                          },
                          {
                            label: t("match.detail.cancel"),
                            onPress: () => setShowDispute(false),
                            variant: "secondary",
                          },
                        ]
              }
            />
          </View>
        ) : null}
      </ScrollScreen>
      {match.club_id ? (
        <GolfVenueSheet
          visible={courseSheetOpen}
          clubId={match.club_id}
          initialKind="field"
          onClose={() => setCourseSheetOpen(false)}
          onPick={(pick) => void onCoursePick(pick)}
        />
      ) : null}
    </>
  );
}
