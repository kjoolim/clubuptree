import { combineHolePars, defaultHoleStroke } from "@clubuptree/core";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";

import { useAuth } from "../../../lib/auth/AuthContext";
import { keyValueStore } from "../../../lib/platform/keyValueStore";
import { ariaPressed } from "../../../ui/ariaPressed";
import { Badge } from "../../../ui/Badge";
import { Banner } from "../../../ui/Banner";
import { BottomActionBar } from "../../../ui/BottomActionBar";
import { BottomSheet } from "../../../ui/BottomSheet";
import { Chip } from "../../../ui/Chip";
import { LineIcon } from "../../../ui/LineIcon";
import { ListRow } from "../../../ui/ListRow";
import { ScreenHeader } from "../../../ui/ScreenHeader";
import { SegmentedControl } from "../../../ui/SegmentedControl";
import { useTheme } from "../../../ui/theme";
import { fontFamily } from "../../../ui/tokens";
import { listClubMembers } from "../../club/membersApi";
import { useClubStore } from "../../club/clubStore";
import { GolfVenueSheet } from "../../golfVenues/components/GolfVenueSheet";
import { pickLabel, type GolfVenuePick } from "../../golfVenues/venueView";
import { submitGolfRound } from "../api";
import { ScorecardInputGrid, STROKE_MAX, STROKE_MIN } from "../components/ScorecardInputGrid";

// SCR-203 골프 라운드 입력 (FR-B10, FLOW-05, 목업 GolfInput · IMPLEMENTATION_GUIDE 5.7 · T-048a)

const MAX_COMPANIONS = 3;
const MAX_RECENT_COURSES = 5;
const PAR_MIN = 27;
const PAR_MAX = 80;
const PAD_ROWS = [
  ["1", "2", "3"],
  ["4", "5", "6"],
  ["7", "8", "9"],
  ["clear", "0", "hole"],
] as const;

type PadKey = (typeof PAD_ROWS)[number][number];
type Member = { user_id: string; name: string; is_placeholder: boolean };
type GrossMap = Record<string, string>;
type HoleMap = Record<string, number[]>;
/** 고른 골프장·코스 (FR-B28 ③). 이름·홀·파를 손으로 바꾸면 코스 연결은 풀린다 */
type VenueLink = {
  venueId: string;
  frontId: string | null;
  backId: string | null;
  frontName: string | null;
  backName: string | null;
};

function coursesKey(clubId: string) {
  return `golf:recent-courses:${clubId}`;
}

function companionsKey(clubId: string) {
  return `golf:recent-companions:${clubId}`;
}

function defaultPar(holes: 9 | 18) {
  return holes === 18 ? 72 : 36;
}

function parseGross(value: string): number | null {
  if (!value.length) return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return n;
}

export function GolfInputScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { user } = useAuth();
  const { eventId } = useLocalSearchParams<{ eventId?: string }>();
  const clubId = useClubStore((s) => s.activeClubId);

  const [roundKind, setRoundKind] = useState<"screen" | "field">("screen");
  const [courseName, setCourseName] = useState("");
  const [recentCourses, setRecentCourses] = useState<string[]>([]);
  const [holes, setHoles] = useState<9 | 18>(18);
  const [par, setPar] = useState(72);
  const [venueLink, setVenueLink] = useState<VenueLink | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [recentCompanionIds, setRecentCompanionIds] = useState<string[]>([]);
  const [companions, setCompanions] = useState<string[]>([]);
  const [grossByUser, setGrossByUser] = useState<GrossMap>({});
  const [activeScoreUser, setActiveScoreUser] = useState<string | null>(null);
  const [holeByUser, setHoleByUser] = useState<HoleMap>({});
  const [showHoles, setShowHoles] = useState(false);
  const [companionScores, setCompanionScores] = useState(false);
  const [holePars, setHolePars] = useState<number[] | null>(null);
  const [mulligan, setMulligan] = useState(false);
  const [sheet, setSheet] = useState<"rules" | "par" | "companions" | "venue" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedId, setSubmittedId] = useState<string | null>(null);

  const myId = user?.id ?? null;

  const loadMeta = useCallback(async () => {
    if (!clubId) return;
    const [courseRaw, companionRaw, memberRows] = await Promise.all([
      keyValueStore.getItem(coursesKey(clubId)),
      keyValueStore.getItem(companionsKey(clubId)),
      listClubMembers(clubId).catch(() => []),
    ]);
    setRecentCourses(courseRaw ? (JSON.parse(courseRaw) as string[]) : []);
    setRecentCompanionIds(companionRaw ? (JSON.parse(companionRaw) as string[]) : []);
    setMembers(
      memberRows.map((m) => ({
        user_id: m.user_id,
        name: m.name,
        is_placeholder: Boolean(m.is_placeholder),
      })),
    );
  }, [clubId]);

  useEffect(() => {
    void loadMeta();
  }, [loadMeta]);

  useEffect(() => {
    if (myId && activeScoreUser == null) setActiveScoreUser(myId);
  }, [myId, activeScoreUser]);

  const memberName = useMemo(() => {
    const map = Object.fromEntries(members.map((m) => [m.user_id, m.name]));
    return (id: string) => map[id] ?? t("match.golf.unknownMember");
  }, [members, t]);

  /** 저장·확인용 참가자(동반자 포함). 홀별 그리드 행은 companionScores ON일 때만 동반자 표시 */
  const scoreTargets = useMemo(
    () => (myId ? [myId, ...companions] : companions),
    [myId, companions],
  );

  const activeGross = activeScoreUser ? (grossByUser[activeScoreUser] ?? "") : "";

  const vsPar = useMemo(() => {
    const g = parseGross(activeGross);
    if (g == null) return null;
    const diff = g - par;
    if (diff === 0) return t("match.golf.evenPar");
    return t("match.golf.vsPar", { sign: diff > 0 ? "+" : "", n: diff });
  }, [activeGross, par, t]);

  const grossInvalid = useMemo(() => {
    const g = parseGross(activeGross);
    return g != null && (g < 18 || g > 200);
  }, [activeGross]);

  const validation = useMemo(() => {
    if (!clubId || !myId) return { ok: false, reason: "noClub" as const };
    if (!courseName.trim()) return { ok: false, reason: "course" as const };
    for (const uid of scoreTargets) {
      const g = parseGross(grossByUser[uid] ?? "");
      if (g == null || g < 18 || g > 200) return { ok: false, reason: "gross" as const };
    }
    return { ok: true as const };
  }, [clubId, myId, courseName, scoreTargets, grossByUser]);

  const companionCandidates = useMemo(() => {
    const recent = recentCompanionIds
      .map((id) => members.find((m) => m.user_id === id))
      .filter((m): m is Member => !!m && m.user_id !== myId);
    const rest = members.filter((m) => m.user_id !== myId);
    const seen = new Set<string>();
    return [...recent, ...rest].filter((m) => {
      if (seen.has(m.user_id)) return false;
      seen.add(m.user_id);
      return true;
    });
  }, [members, myId, recentCompanionIds]);

  function close() {
    if (router.canGoBack()) router.back();
    else router.replace("/record" as Href);
  }

  function unlinkCourses() {
    setVenueLink((v) =>
      v ? { venueId: v.venueId, frontId: null, backId: null, frontName: null, backName: null } : v,
    );
  }

  function changeHoles(next: 9 | 18) {
    setHoles(next);
    setPar(defaultPar(next));
    setHolePars(null);
    setHoleByUser({});
    unlinkCourses();
  }

  function changePar(next: number) {
    setPar(next);
    setHolePars(null);
    unlinkCourses();
  }

  function changeCourseName(next: string) {
    setCourseName(next);
    setVenueLink(null);
    setHolePars(null);
  }

  function onVenuePick(pick: GolfVenuePick) {
    setCourseName(pickLabel(pick));
    setRoundKind(pick.venue.kind);
    const nextHoles = pick.combo?.holes ?? holes;
    if (pick.combo) {
      setHoles(pick.combo.holes);
      setPar(pick.combo.par);
    }
    const pars = combineHolePars(
      pick.front?.hole_pars ?? null,
      pick.back?.hole_pars ?? null,
      (pick.combo?.holes ?? nextHoles) as 9 | 18,
    );
    setHolePars(pars);
    setHoleByUser({});
    setVenueLink({
      venueId: pick.venue.id,
      frontId: pick.combo ? (pick.front?.id ?? null) : null,
      backId: pick.combo ? (pick.back?.id ?? null) : null,
      frontName: pick.combo ? (pick.front?.name ?? null) : null,
      backName: pick.combo ? (pick.back?.name ?? null) : null,
    });
    setSheet(null);
  }

  function ensureHoleRow(userId: string, length: number): number[] {
    const existing = holeByUser[userId];
    if (existing?.length === length) return existing;
    return Array.from({ length }, (_, i) => defaultHoleStroke(holePars?.[i] ?? null));
  }

  function toggleCompanion(id: string) {
    if (companions.includes(id)) {
      setCompanions((prev) => prev.filter((c) => c !== id));
      setGrossByUser(({ [id]: _drop, ...rest }) => rest);
      if (activeScoreUser === id) setActiveScoreUser(myId);
      return;
    }
    if (companions.length >= MAX_COMPANIONS) return;
    setCompanions((prev) => [...prev, id]);
  }

  function pickScoreUser(id: string) {
    setActiveScoreUser((cur) => (cur === id ? myId : id));
  }

  function onPadKey(key: PadKey) {
    if (!activeScoreUser) return;
    if (key === "hole") {
      setShowHoles((v) => !v);
      return;
    }
    if (key === "clear") {
      setGrossByUser((prev) => ({ ...prev, [activeScoreUser]: "" }));
      return;
    }
    setGrossByUser((prev) => {
      const cur = prev[activeScoreUser] ?? "";
      if (cur.length >= 3) return prev;
      return { ...prev, [activeScoreUser]: `${cur}${key}` };
    });
  }

  function bumpHole(userId: string, index: number, delta: number) {
    setHoleByUser((prev) => {
      const base = prev[userId] ?? ensureHoleRow(userId, holes);
      const row = [...base];
      row[index] = Math.min(STROKE_MAX, Math.max(STROKE_MIN, (row[index] ?? STROKE_MIN) + delta));
      return { ...prev, [userId]: row };
    });
  }

  useEffect(() => {
    if (!showHoles) return;
    setHoleByUser((prev) => {
      const next = { ...prev };
      const targets = companionScores && myId ? [myId, ...companions] : myId ? [myId] : [];
      for (const uid of targets) {
        if (!next[uid] || next[uid]!.length !== holes) {
          next[uid] = Array.from({ length: holes }, (_, i) =>
            defaultHoleStroke(holePars?.[i] ?? null),
          );
        }
      }
      return next;
    });
  }, [showHoles, holes, holePars, companionScores, companions, myId]);

  useEffect(() => {
    if (!showHoles) return;
    const targets = companionScores && myId ? [myId, ...companions] : myId ? [myId] : [];
    setGrossByUser((prev) => {
      const next = { ...prev };
      for (const uid of targets) {
        const row = holeByUser[uid];
        if (!row?.length) continue;
        next[uid] = String(row.reduce((a, b) => a + b, 0));
      }
      return next;
    });
  }, [holeByUser, showHoles, companionScores, companions, myId]);

  async function persistRecent() {
    if (!clubId) return;
    const course = courseName.trim();
    if (course) {
      const nextCourses = [course, ...recentCourses.filter((c) => c !== course)].slice(
        0,
        MAX_RECENT_COURSES,
      );
      setRecentCourses(nextCourses);
      await keyValueStore.setItem(coursesKey(clubId), JSON.stringify(nextCourses));
    }
    const nextCompanions = [
      ...companions,
      ...recentCompanionIds.filter((id) => !companions.includes(id)),
    ].slice(0, 10);
    setRecentCompanionIds(nextCompanions);
    await keyValueStore.setItem(companionsKey(clubId), JSON.stringify(nextCompanions));
  }

  async function onSave() {
    if (busy) return;
    if (!validation.ok) {
      setError(t(`match.golf.reason.${validation.reason}`));
      return;
    }
    if (!clubId || !myId) return;
    setBusy(true);
    setError(null);
    try {
      const key = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}`;
      const scores = scoreTargets.map((user_id) => {
        const gross = parseGross(grossByUser[user_id] ?? "")!;
        const hole_scores = holeByUser[user_id];
        const hasHoles = hole_scores?.some((n) => n > 0);
        return {
          user_id,
          gross,
          ...(hasHoles ? { hole_scores } : {}),
          ...(user_id === myId && mulligan ? { mulligans_used: 1 } : {}),
        };
      });
      const matchId = await submitGolfRound({
        club_id: clubId,
        event_id: eventId,
        round_kind: roundKind,
        course_name: courseName.trim(),
        holes,
        par,
        ...(venueLink
          ? {
              venue_id: venueLink.venueId,
              ...(venueLink.frontId ? { front_course_id: venueLink.frontId } : {}),
              ...(venueLink.backId ? { back_course_id: venueLink.backId } : {}),
            }
          : {}),
        scores,
        local_rules_applied: mulligan ? [{ rule_id: "mulligan", value: true }] : [],
        idempotency_key: key,
      });
      await persistRecent();
      setSubmittedId(matchId);
    } catch (e) {
      setError(
        e instanceof Error && e.name === "VALIDATION_FAILED"
          ? t("match.golf.validationFailed")
          : t("match.golf.error"),
      );
    } finally {
      setBusy(false);
    }
  }

  const header = (
    <ScreenHeader
      title={t("match.golf.title")}
      leading={{ kind: "close", label: t("match.golf.close"), onPress: close }}
      trailing={{
        label: t("match.golf.rules"),
        accessibilityLabel: t("match.golf.rulesSheet.title"),
        onPress: () => setSheet("rules"),
      }}
    />
  );

  if (submittedId) {
    const solo = companions.length === 0;
    return (
      <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
        {header}
        <View style={{ flex: 1, padding: theme.space[4], gap: theme.space[3] }}>
          <Text accessibilityRole="header" style={{ ...theme.text.title, color: theme.colors.ink }}>
            {solo ? t("match.golf.savedTitle") : t("match.golf.pendingTitle")}
          </Text>
          {!solo ? <Banner tone="info" message={t("match.golf.pendingBody")} /> : null}
        </View>
        <BottomActionBar
          actions={[
            {
              label: t("match.golf.viewMatch"),
              onPress: () => router.replace(`/match/${submittedId}` as Href),
              variant: "primary",
            },
            {
              label: t("match.golf.backToRecord"),
              onPress: () => router.replace("/record" as Href),
              variant: "secondary",
            },
          ]}
        />
      </View>
    );
  }

  const activeIsMe = activeScoreUser === myId;
  const scoreLabel = activeIsMe
    ? t("match.golf.myScore")
    : t("match.golf.scoreOf", { name: memberName(activeScoreUser ?? "") });
  const padCell = {
    flex: 1,
    minHeight: theme.size.buttonLg,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surface,
    alignItems: "center",
    justifyContent: "center",
  } as const;
  const stepButton = {
    width: theme.size.touchMin,
    height: theme.size.touchMin,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.surfaceAlt,
    alignItems: "center",
    justifyContent: "center",
  } as const;

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      {header}
      <ScrollView
        contentContainerStyle={{ padding: theme.space[4], gap: theme.space[3] }}
        keyboardShouldPersistTaps="handled"
      >
        {error ? <Banner tone="danger" message={error} /> : null}

        <SegmentedControl
          accessibilityLabel={t("match.golf.roundKind")}
          value={roundKind}
          onChange={(v) => setRoundKind(v as "screen" | "field")}
          options={[
            { value: "screen", label: t("match.golf.kind.screen") },
            { value: "field", label: t("match.golf.kind.field") },
          ]}
        />

        <TextInput
          value={courseName}
          onChangeText={changeCourseName}
          accessibilityLabel={t("match.golf.course")}
          placeholder={t("match.golf.coursePlaceholder")}
          placeholderTextColor={theme.colors.inkMuted}
          style={{
            ...theme.text.body,
            borderWidth: 1,
            borderColor: theme.colors.lineStrong,
            backgroundColor: theme.colors.surface,
            color: theme.colors.ink,
            minHeight: theme.size.buttonLg,
            borderRadius: theme.radius.md,
            paddingHorizontal: theme.space[4],
          }}
        />
        {recentCourses.length > 0 || clubId ? (
          <View
            accessibilityLabel={t("match.golf.recentCourses")}
            style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.space[2] }}
          >
            <Chip
              label={t("golfVenues.open")}
              accessibilityLabel={t("golfVenues.title")}
              dashed
              selected={venueLink !== null}
              onPress={() => setSheet("venue")}
            />
            {recentCourses.map((c) => (
              <Chip
                key={c}
                label={c}
                selected={courseName === c}
                onPress={() => changeCourseName(c)}
              />
            ))}
          </View>
        ) : null}

        <View style={{ flexDirection: "row", alignItems: "center", gap: theme.space[2] }}>
          <View
            accessibilityLabel={t("match.golf.holesLabel")}
            style={{
              flexDirection: "row",
              padding: theme.space[1],
              borderRadius: theme.radius.pill,
              backgroundColor: theme.colors.surfaceAlt,
            }}
          >
            {([18, 9] as const).map((n) => {
              const selected = holes === n;
              return (
                <Pressable
                  key={n}
                  accessibilityRole="button"
                  accessibilityLabel={t(`match.golf.holes.${n}`)}
                  accessibilityState={{ selected }}
                  {...ariaPressed(selected)}
                  onPress={() => changeHoles(n)}
                  style={{
                    minHeight: theme.size.touchMin - theme.space[2],
                    paddingHorizontal: theme.space[4],
                    justifyContent: "center",
                    borderRadius: theme.radius.pill,
                    backgroundColor: selected ? theme.colors.surface : "transparent",
                  }}
                >
                  <Text
                    style={{
                      ...theme.text.label,
                      color: selected ? theme.colors.ink : theme.colors.inkMuted,
                    }}
                  >
                    {t(`match.golf.holes.${n}`)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("match.golf.parButton", { n: par })}
            onPress={() => setSheet("par")}
            style={{
              flex: 1,
              minHeight: theme.size.touchMin,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "flex-end",
              gap: theme.space[1],
            }}
          >
            <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
              {t("match.golf.parInline")}
            </Text>
            <Text style={{ ...theme.text.label, color: theme.colors.ink }}>
              {t("match.golf.parValue", { n: par })}
            </Text>
          </Pressable>
        </View>

        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            gap: theme.space[2],
          }}
        >
          <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
            {t("match.golf.companions")}
          </Text>
          {companions.map((id) => (
            <Chip
              key={id}
              label={memberName(id)}
              accessibilityLabel={t("match.golf.companionChip", { name: memberName(id) })}
              selected={activeScoreUser === id}
              onPress={() => pickScoreUser(id)}
            />
          ))}
          <Chip
            label={t("match.golf.addCompanion")}
            accessibilityLabel={t("match.golf.companionSheet.title")}
            dashed
            onPress={() => setSheet("companions")}
          />
        </View>
        <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
          {companions.length === 0 ? t("match.golf.soloHint") : t("match.golf.companionScoresHint")}
        </Text>
        {companions.length > 0 ? (
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: companionScores }}
            accessibilityLabel={t("match.golf.companionScoresToggle")}
            onPress={() => setCompanionScores((v) => !v)}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: theme.space[2],
              minHeight: theme.size.touchMin,
            }}
          >
            <View
              style={{
                width: 22,
                height: 22,
                borderRadius: theme.radius.sm,
                borderWidth: 1.5,
                borderColor: theme.colors.lineStrong,
                backgroundColor: companionScores ? theme.colors.brand : theme.colors.surface,
              }}
            />
            <Text style={{ ...theme.text.body, color: theme.colors.ink }}>
              {t("match.golf.companionScoresToggle")}
            </Text>
          </Pressable>
        ) : null}

        <View
          accessible
          accessibilityRole="summary"
          accessibilityLabel={[scoreLabel, activeGross || t("match.golf.noScore"), vsPar]
            .filter(Boolean)
            .join(", ")}
          style={{
            flexDirection: "row",
            alignItems: "flex-end",
            justifyContent: "space-between",
            padding: theme.space[4],
            borderRadius: theme.radius.lg,
            backgroundColor: theme.colors.surface,
          }}
        >
          <Text
            style={{
              ...theme.text.label,
              color: activeIsMe ? theme.colors.ink : theme.colors.brandText,
            }}
          >
            {scoreLabel}
          </Text>
          <View style={{ flexDirection: "row", alignItems: "flex-end", gap: theme.space[1] }}>
            <Text style={{ ...theme.text.score, color: theme.colors.ink }}>
              {activeGross || "—"}
            </Text>
            {vsPar ? (
              <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>{vsPar}</Text>
            ) : null}
          </View>
        </View>
        {grossInvalid ? (
          <Text style={{ ...theme.text.caption, color: theme.colors.danger }}>
            {t("match.golf.grossRange")}
          </Text>
        ) : null}

        <View style={{ gap: theme.space[2] }}>
          {PAD_ROWS.map((row) => (
            <View key={row.join()} style={{ flexDirection: "row", gap: theme.space[2] }}>
              {row.map((key) => {
                const label =
                  key === "clear"
                    ? t("match.golf.padClear")
                    : key === "hole"
                      ? t("match.golf.padHoles")
                      : key;
                const on = key === "hole" && showHoles;
                return (
                  <Pressable
                    key={key}
                    accessibilityRole="button"
                    accessibilityLabel={label}
                    accessibilityState={key === "hole" ? { expanded: showHoles } : undefined}
                    onPress={() => onPadKey(key)}
                    style={{
                      ...padCell,
                      backgroundColor: on ? theme.colors.brandSoft : theme.colors.surface,
                    }}
                  >
                    <Text
                      style={{
                        ...theme.text.heading,
                        fontFamily: fontFamily.bold,
                        color: on ? theme.colors.brandText : theme.colors.ink,
                      }}
                    >
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ))}
        </View>

        {showHoles && myId ? (
          <ScorecardInputGrid
            holes={holes}
            holePars={holePars}
            rows={(companionScores ? [myId, ...companions] : [myId]).map((uid) => ({
              userId: uid,
              name: uid === myId ? t("match.golf.myScore") : memberName(uid),
              scores: holeByUser[uid] ?? ensureHoleRow(uid, holes),
            }))}
            onBump={bumpHole}
            outCourse={venueLink?.frontName}
            inCourse={venueLink?.backName}
          />
        ) : null}
      </ScrollView>

      <BottomActionBar
        actions={[
          {
            label: busy
              ? t("match.golf.saving")
              : companions.length > 0
                ? t("match.golf.saveAndRequest")
                : t("match.golf.saveOnly"),
            onPress: () => void onSave(),
            variant: "primary",
            disabled: busy,
          },
        ]}
      >
        <Pressable
          accessibilityRole="checkbox"
          accessibilityLabel={t("match.golf.mulligan")}
          accessibilityHint={t("match.golf.mulliganHint")}
          accessibilityState={{ checked: mulligan }}
          aria-checked={mulligan}
          onPress={() => setMulligan((v) => !v)}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: theme.space[3],
            minHeight: theme.size.touchMin,
          }}
        >
          <View
            style={{
              width: theme.space[6],
              height: theme.space[6],
              borderRadius: theme.radius.sm,
              borderWidth: mulligan ? 0 : 2,
              borderColor: theme.colors.lineStrong,
              backgroundColor: mulligan ? theme.colors.brand : theme.colors.surface,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            {mulligan ? <LineIcon name="check" color={theme.colors.onBrand} /> : null}
          </View>
          <Text style={{ ...theme.text.body, color: theme.colors.ink }}>
            {t("match.golf.mulligan")}
          </Text>
          <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
            {t("match.golf.clubRule")}
          </Text>
        </Pressable>
      </BottomActionBar>

      <BottomSheet
        visible={sheet === "rules"}
        title={t("match.golf.rulesSheet.title")}
        closeLabel={t("match.golf.close")}
        onClose={() => setSheet(null)}
      >
        <View>
          <ListRow
            title={t("match.golf.rulesSheet.confirm")}
            subtitle={t("match.golf.ruleBanner")}
          />
          <ListRow title={t("match.golf.mulligan")} subtitle={t("match.golf.mulliganHint")} />
          <ListRow title={t("match.golf.rulesSheet.range")} subtitle={t("match.golf.grossRange")} />
          <ListRow
            title={t("rules.search.openSearch")}
            onPress={() => {
              setSheet(null);
              router.push("/rules" as Href);
            }}
            accessibilityLabel={t("rules.search.openSearch")}
            last
          />
        </View>
      </BottomSheet>

      <BottomSheet
        visible={sheet === "par"}
        title={t("match.golf.par")}
        closeLabel={t("match.golf.close")}
        onClose={() => setSheet(null)}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: theme.space[6],
          }}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("match.golf.parMinus")}
            onPress={() => changePar(Math.max(PAR_MIN, par - 1))}
            style={stepButton}
          >
            <Text style={{ ...theme.text.title, color: theme.colors.brandText }}>−</Text>
          </Pressable>
          <Text
            accessibilityLiveRegion="polite"
            style={{ ...theme.text.display, color: theme.colors.ink }}
          >
            {t("match.golf.parValue", { n: par })}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("match.golf.parPlus")}
            onPress={() => changePar(Math.min(PAR_MAX, par + 1))}
            style={stepButton}
          >
            <Text style={{ ...theme.text.title, color: theme.colors.brandText }}>+</Text>
          </Pressable>
        </View>
      </BottomSheet>

      <GolfVenueSheet
        visible={sheet === "venue"}
        clubId={clubId}
        initialKind={roundKind}
        onClose={() => setSheet(null)}
        onPick={onVenuePick}
      />

      <BottomSheet
        visible={sheet === "companions"}
        title={t("match.golf.companionSheet.title")}
        closeLabel={t("match.golf.close")}
        onClose={() => setSheet(null)}
      >
        <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
          {t("match.golf.companionSheet.hint", { max: MAX_COMPANIONS })}
        </Text>
        {companionCandidates.length === 0 ? (
          <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
            {t("match.golf.companionSheet.empty")}
          </Text>
        ) : (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.space[2] }}>
            {companionCandidates.map((m) => (
              <View
                key={m.user_id}
                style={{ flexDirection: "row", alignItems: "center", gap: theme.space[1] }}
              >
                <Chip
                  label={m.name}
                  accessibilityLabel={
                    m.is_placeholder ? `${m.name}, ${t("roster.badgeNotJoined")}` : m.name
                  }
                  selected={companions.includes(m.user_id)}
                  onPress={() => toggleCompanion(m.user_id)}
                />
                {m.is_placeholder ? (
                  <Badge label={t("roster.badgeNotJoined")} variant="warning-soft" />
                ) : null}
              </View>
            ))}
          </View>
        )}
      </BottomSheet>
    </View>
  );
}
