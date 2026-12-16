import {
  defaultGroupCount,
  defaultStartMode,
  groupsFit,
  MAX_GROUP_SIZE,
  MAX_GROUPS,
  MIN_GROUP_SIZE,
  MIN_GROUPS,
  resolveGroupHandicaps,
  type StartMode,
} from "@clubuptree/core";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, Text, View } from "react-native";

import { useAuth } from "../../../lib/auth/AuthContext";
import {
  deviceTimeZone,
  formatDateLabel,
  isDate,
  isTime,
  utcToZoned,
  zonedToUtc,
} from "../../../lib/datetime";
import { canRenderCardImage, type CardImage } from "../../../lib/platform/shareImage";
import { ariaPressed } from "../../../ui/ariaPressed";
import { Badge } from "../../../ui/Badge";
import { Banner } from "../../../ui/Banner";
import { BottomActionBar } from "../../../ui/BottomActionBar";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { Chip } from "../../../ui/Chip";
import { ScreenHeader } from "../../../ui/ScreenHeader";
import { SegmentedControl } from "../../../ui/SegmentedControl";
import { Skeleton } from "../../../ui/Skeleton";
import { Toggle } from "../../../ui/Toggle";
import { useTheme } from "../../../ui/theme";
import { getGolfStartDefaults, GOLF_START_DEFAULTS, type GolfStartDefaults } from "../../club/api";
import { useClubStore } from "../../club/clubStore";
import { getClubSettingsOverview } from "../../club/settingsApi";
import {
  getEventDetail,
  listEventRsvpRoster,
  setMemberRsvp,
  type EventRsvpRosterMember,
} from "../../events/rsvpApi";
import { drawGroupCard, groupCardSize } from "../../share/groupCard";
import { ShareActions } from "../../share/ShareActions";
import {
  type GolfSheet,
  type GroupConstraintWire,
  canMakeTeams,
  finalizeTeamSheet,
  revealTeamSheet,
  getGolfEventInfo,
  invokeGroupsBalance,
  listEventPlayers,
  listGroupHandicaps,
  listSavedGroupConstraints,
  loadGolfGroupsSheet,
  saveTeamSheet,
} from "../api";
import { GroupAddMembersSheet } from "../components/GroupAddMembersSheet";
import { GroupCard } from "../components/GroupCard";
import { RevealModePicker, type GroupRevealMode } from "../components/RevealModePicker";
import { TeeTimesCard } from "../components/TeeTimesCard";
import {
  addableGroupMembers,
  averageSpread,
  buildGroupCardModel,
  buildGroupRows,
  buildGroupsShareText,
  courseLabelsFor,
  fillStarts,
  findMyGroup,
  groupAverages,
  groupsBalanceFailureKey,
  resizeMeta,
  summarizeGroupGender,
  TEE_INTERVALS,
  type GroupMeta,
  type GroupPlayer,
} from "../groupsForm";
import { compactGroupMeta, courseNamesFor, startCoursePair } from "../startCourse";

// FR-B13·B15: 골프 조편성은 자동·수동만 (드래프트는 족구 편짜기 FR-B25)
type Mode = "auto" | "manual";

type GenderMixOption = "any" | "same" | "mixed";

type LocalConstraint =
  | { key: string; type: "same"; a: string; b: string }
  | { key: string; type: "diff"; a: string; b: string }
  | { key: string; type: "fix_team"; player_id: string; team_index: number }
  | { key: string; type: "captain"; player_id: string };

type Loaded = {
  title: string;
  clubId: string;
  /** 사용자 타임존의 라운드 날짜 'YYYY-MM-DD' */
  date: string;
  firstTee: string;
  players: GroupPlayer[];
  allowed: boolean;
  presets: { id: string; label: string; constraint_def: Record<string, unknown> }[];
  sheet: GolfSheet | null;
  /** FR-B18 클럽 골프 출발 기본값 */
  startDefaults: GolfStartDefaults;
  /** 골프장 등록 코스 이름 (없으면 빈 배열 → 자유 입력) */
  venueCourses: string[];
};

function toWire(c: LocalConstraint): GroupConstraintWire {
  if (c.type === "same") return { type: "same", a: c.a, b: c.b };
  if (c.type === "diff") return { type: "diff", a: c.a, b: c.b };
  if (c.type === "fix_team") {
    return { type: "fix_team", player_id: c.player_id, team_index: c.team_index };
  }
  return { type: "captain", player_id: c.player_id };
}

function withGenderMix(hard: LocalConstraint[], mix: GenderMixOption): GroupConstraintWire[] {
  const wires = hard.map(toWire);
  if (mix === "same" || mix === "mixed") wires.push({ type: "gender_mix", mode: mix });
  return wires;
}

function sheetMeta(sheet: GolfSheet, count: number, tz: string): GroupMeta[] {
  const meta = resizeMeta([], count);
  for (const g of sheet.team_sheet_groups) {
    if (g.group_no < 1 || g.group_no > count) continue;
    meta[g.group_no - 1] = {
      tee: g.tee_time ? utcToZoned(g.tee_time, tz).time : "",
      course: g.start_course ?? "",
    };
  }
  return meta;
}

/** SCR-206 골프 조편성 (FR-B13·B15·B17). 조편성 권한이 없으면 확정된 조편성과 "내 조"를 보여준다 */
export function GroupsScreen() {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const { user } = useAuth();
  const { id } = useLocalSearchParams<{ id: string }>();
  const clubName = useClubStore((s) => s.clubs.find((c) => c.id === s.activeClubId)?.name ?? "");
  const tz = deviceTimeZone();
  const locale = i18n?.language ?? "ko";
  const timeLabel = useCallback((hhmm: string) => hhmm, []);

  const [data, setData] = useState<Loaded | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [mode, setMode] = useState<Mode>("manual");
  const [assignment, setAssignment] = useState<Record<string, number | null>>({});
  const [captains, setCaptains] = useState<Record<number, string>>({});
  const [selected, setSelected] = useState<string | null>(null);
  const [groupSize, setGroupSize] = useState(MAX_GROUP_SIZE);
  const [teamCount, setTeamCount] = useState(1);
  const [meta, setMeta] = useState<GroupMeta[]>([]);
  const [firstTee, setFirstTee] = useState("");
  const [interval, setIntervalMin] = useState<number>(GOLF_START_DEFAULTS.teeIntervalMin);
  const [startModeOverride, setStartMode] = useState<StartMode | null>(null);
  const [shareHandicap, setShareHandicap] = useState(true);
  const [sheetId, setSheetId] = useState<string | undefined>();
  const [version, setVersion] = useState(1);
  const [seed, setSeed] = useState<number | undefined>();
  const [finalized, setFinalized] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [constraints, setConstraints] = useState<LocalConstraint[]>([]);
  const [genderMix, setGenderMix] = useState<GenderMixOption>("any");
  const [revealMode, setRevealMode] = useState<GroupRevealMode>("on_finalize");
  const [revealDate, setRevealDate] = useState("");
  const [revealTime, setRevealTime] = useState("07:00");
  const [revealed, setRevealed] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [addable, setAddable] = useState<EventRsvpRosterMember[]>([]);
  const [addBusy, setAddBusy] = useState(false);

  const reload = useCallback(async () => {
    if (!id) return;
    setLoadError(false);
    const [detail, golf, allowed, sheet, eventPlayers] = await Promise.all([
      getEventDetail(id),
      getGolfEventInfo(id),
      canMakeTeams(id),
      loadGolfGroupsSheet(id),
      listEventPlayers(id),
    ]);
    const [handicaps, presets, clubDefaults] = allowed
      ? await Promise.all([
          listGroupHandicaps(id),
          listSavedGroupConstraints(detail.event.club_id),
          getGolfStartDefaults(detail.event.club_id),
        ])
      : [[], [], GOLF_START_DEFAULTS];
    if (allowed) {
      const overview = await getClubSettingsOverview(detail.event.club_id).catch(() => null);
      if (overview) setRevealMode(overview.settings.group_reveal_default);
    }
    const startDefaults: GolfStartDefaults = {
      ...clubDefaults,
      courseLabels: courseLabelsFor(golf.place?.course_labels, clubDefaults.courseLabels),
    };
    const resolved = resolveGroupHandicaps(
      eventPlayers.map((g) => {
        const h = handicaps.find((x) => x.user_id === g.user_id);
        return { id: g.user_id, value: h?.handicap ?? null, provisional: h?.provisional ?? true };
      }),
    );
    const players: GroupPlayer[] = eventPlayers.map((g) => {
      const row = handicaps.find((x) => x.user_id === g.user_id);
      const raw = row?.gender;
      const gender = raw === "male" || raw === "female" || raw === "other" ? raw : null;
      return {
        user_id: g.user_id,
        name: g.name,
        handicap: resolved.shown[g.user_id] ?? null,
        gender: allowed ? gender : undefined,
        is_placeholder: g.is_placeholder,
      };
    });
    const local = utcToZoned(golf.tee_time ?? detail.event.starts_at, tz);
    setData({
      title: detail.event.title,
      clubId: detail.event.club_id,
      date: local.date,
      firstTee: local.time,
      players,
      allowed,
      presets,
      sheet,
      startDefaults,
      venueCourses: golf.courses ?? [],
    });
    setFirstTee(local.time);
    setRevealDate(local.date);
    setIntervalMin(startDefaults.teeIntervalMin);
    setGenderMix(startDefaults.genderMixDefault ?? "any");

    const size = MAX_GROUP_SIZE;
    const count = sheet?.team_count ?? defaultGroupCount(players.length, size);
    setGroupSize(size);
    setTeamCount(count);
    const next: Record<string, number | null> = Object.fromEntries(
      players.map((p) => [p.user_id, null]),
    );
    const cap: Record<number, string> = {};
    if (sheet) {
      setSheetId(sheet.id);
      setVersion(sheet.version);
      setMode(sheet.mode === "auto" ? "auto" : "manual");
      setSeed(sheet.seed ?? undefined);
      setFinalized(sheet.status === "final");
      setRevealed(Boolean(sheet.revealed_at));
      for (const s of sheet.team_slots) {
        next[s.user_id] = s.team_no;
        if (s.is_captain) cap[s.team_no - 1] = s.user_id;
      }
      setMeta(sheetMeta(sheet, count, tz));
    } else {
      setMeta(resizeMeta([], count));
    }
    setAssignment(next);
    setCaptains(cap);
  }, [id, tz]);

  useEffect(() => {
    void reload().catch(() => setLoadError(true));
  }, [reload]);

  const players = useMemo(() => data?.players ?? [], [data]);
  const averages = useMemo(
    () => groupAverages(players, assignment, teamCount),
    [assignment, players, teamCount],
  );
  const spread = averageSpread(averages);
  const rows = useMemo(
    () => buildGroupRows(players, assignment, captains, meta, teamCount),
    [players, assignment, captains, meta, teamCount],
  );
  const startDefaults = data?.startDefaults ?? GOLF_START_DEFAULTS;
  const startMode = startModeOverride ?? defaultStartMode(teamCount, startDefaults.splitMinGroups);
  const intervalOptions = useMemo(
    () =>
      [...new Set<number>([...TEE_INTERVALS, startDefaults.teeIntervalMin])].sort((a, b) => a - b),
    [startDefaults.teeIntervalMin],
  );
  const unassigned = players.filter((p) => assignment[p.user_id] == null);
  const oversized = rows.filter((r) => r.members.length > groupSize).map((r) => r.no);

  function back() {
    if (router.canGoBack()) router.back();
    else if (id) router.replace(`/event/${id}` as Href);
  }

  function applyCount(count: number) {
    setTeamCount(count);
    setMeta((prev) => resizeMeta(prev, count));
    setAssignment((prev) =>
      Object.fromEntries(
        Object.entries(prev).map(([uid, no]) => [uid, no != null && no > count ? null : no]),
      ),
    );
    setCaptains((prev) =>
      Object.fromEntries(Object.entries(prev).filter(([idx]) => Number(idx) < count)),
    );
  }

  function applySize(size: number) {
    setGroupSize(size);
    applyCount(defaultGroupCount(players.length, size));
  }

  function setGroupMeta(index: number, patch: Partial<GroupMeta>) {
    setMeta((prev) => prev.map((m, i) => (i === index ? { ...m, ...patch } : m)));
  }

  const venueCourses = data?.venueCourses ?? [];
  const courseNames = courseNamesFor(venueCourses, startDefaults.courseLabels);
  const fillPair = startCoursePair(courseNames, startDefaults.courseLabels);

  function fillTees() {
    setMeta(fillStarts(firstTee, interval, teamCount, startMode, fillPair));
  }

  function assignTo(teamNo: number | null) {
    if (!selected) return;
    setAssignment((prev) => ({ ...prev, [selected]: teamNo }));
    setCaptains((prev) =>
      Object.fromEntries(Object.entries(prev).filter(([, uid]) => uid !== selected)),
    );
    setSelected(null);
  }

  function makeCaptain() {
    if (!selected) return;
    const no = assignment[selected];
    if (no == null) return;
    setCaptains((prev) => ({ ...prev, [no - 1]: selected }));
    setSelected(null);
  }

  function addConstraint(kind: LocalConstraint["type"]) {
    if (players.length < 2) return;
    const key = `${Date.now()}`;
    const a = players[0]!.user_id;
    const b = players[1]!.user_id;
    if (kind === "same" || kind === "diff") {
      setConstraints((prev) => [...prev, { key, type: kind, a, b }]);
    } else if (kind === "fix_team") {
      setConstraints((prev) => [...prev, { key, type: "fix_team", player_id: a, team_index: 0 }]);
    } else {
      setConstraints((prev) => [...prev, { key, type: "captain", player_id: a }]);
    }
  }

  function applyPreset(def: Record<string, unknown>) {
    const type = String(def.type ?? "");
    const members = Array.isArray(def.members) ? (def.members as string[]) : [];
    const key = `preset-${Date.now()}`;
    if ((type === "same" || type === "diff") && members.length >= 2) {
      setConstraints((prev) => [...prev, { key, type, a: members[0]!, b: members[1]! }]);
    } else if (type === "fixed_group" && members[0]) {
      const groupNo = Number(def.group_no ?? 1);
      setConstraints((prev) => [
        ...prev,
        {
          key,
          type: "fix_team",
          player_id: String(members[0]),
          team_index: Math.max(0, groupNo - 1),
        },
      ]);
    } else if (type === "captain" && members[0]) {
      setConstraints((prev) => [...prev, { key, type: "captain", player_id: String(members[0]) }]);
    }
  }

  async function onAutoBalance(nextSeed?: number) {
    if (!id) return;
    setBusy(true);
    setErrorKey(null);
    const fits = groupsFit(players.length, teamCount, groupSize);
    if (players.length === 0 || !fits) {
      setErrorKey(
        groupsBalanceFailureKey({
          playerCount: players.length,
          fits,
          errorName: players.length === 0 ? "" : "VALIDATION_FAILED",
        }),
      );
      setBusy(false);
      return;
    }
    try {
      const result = await invokeGroupsBalance({
        event_id: id,
        group_count: teamCount,
        group_size: groupSize,
        player_ids: players.map((p) => p.user_id),
        constraints: withGenderMix(constraints, genderMix),
        seed: nextSeed,
      });
      setSeed(result.seed);
      const next: Record<string, number | null> = Object.fromEntries(
        players.map((p) => [p.user_id, null]),
      );
      const cap: Record<number, string> = {};
      for (const g of result.groups) {
        for (const uid of g.player_ids) next[uid] = g.group_no;
        if (g.captain_id) cap[g.group_no - 1] = g.captain_id;
      }
      setAssignment(next);
      setCaptains(cap);
      setMode("auto");
    } catch (e) {
      const name = e instanceof Error ? e.name : "";
      setErrorKey(
        groupsBalanceFailureKey({
          playerCount: players.length,
          fits,
          errorName: name,
        }),
      );
    } finally {
      setBusy(false);
    }
  }

  async function openAddMembers() {
    if (!id) return;
    setErrorKey(null);
    setAddBusy(true);
    try {
      const roster = await listEventRsvpRoster(id);
      setAddable(
        addableGroupMembers(
          roster,
          players.map((p) => p.user_id),
        ),
      );
      setAddOpen(true);
    } catch {
      setErrorKey("groups.addMemberError");
    } finally {
      setAddBusy(false);
    }
  }

  async function addGoingMember(memberId: string) {
    if (!id || !data) return;
    setAddBusy(true);
    setErrorKey(null);
    try {
      const result = await setMemberRsvp(id, memberId, "going");
      if (result.status !== "going") {
        setErrorKey("groups.addWaitlist");
        const roster = await listEventRsvpRoster(id).catch(() => addable);
        setAddable(
          addableGroupMembers(
            roster,
            players.map((p) => p.user_id),
          ),
        );
        return;
      }
      const [eventPlayers, handicaps] = await Promise.all([
        listEventPlayers(id),
        listGroupHandicaps(id),
      ]);
      const resolved = resolveGroupHandicaps(
        eventPlayers.map((g) => {
          const h = handicaps.find((x) => x.user_id === g.user_id);
          return { id: g.user_id, value: h?.handicap ?? null, provisional: h?.provisional ?? true };
        }),
      );
      const nextPlayers: GroupPlayer[] = eventPlayers.map((g) => {
        const row = handicaps.find((x) => x.user_id === g.user_id);
        const raw = row?.gender;
        const gender = raw === "male" || raw === "female" || raw === "other" ? raw : null;
        return {
          user_id: g.user_id,
          name: g.name,
          handicap: resolved.shown[g.user_id] ?? null,
          gender,
          is_placeholder: g.is_placeholder,
        };
      });
      setData((prev) => (prev ? { ...prev, players: nextPlayers } : prev));
      setAssignment((prev) => {
        const next = { ...prev };
        for (const p of nextPlayers) {
          if (!(p.user_id in next)) next[p.user_id] = null;
        }
        return next;
      });
      const roster = await listEventRsvpRoster(id).catch(() => [] as EventRsvpRosterMember[]);
      setAddable(
        addableGroupMembers(
          roster,
          nextPlayers.map((p) => p.user_id),
        ),
      );
    } catch {
      setErrorKey("groups.addMemberError");
    } finally {
      setAddBusy(false);
    }
  }

  async function onFinalize() {
    if (!id || !data) return;
    setBusy(true);
    setErrorKey(null);
    try {
      const slots = Object.entries(assignment)
        .filter(([, no]) => no != null)
        .map(([user_id, no]) => ({
          user_id,
          team_no: no!,
          is_captain: captains[no! - 1] === user_id,
        }));
      const saved = await saveTeamSheet({
        sheet_id: sheetId,
        event_id: id,
        kind: "golf_groups",
        mode,
        team_count: teamCount,
        slots,
        constraints: withGenderMix(constraints, genderMix),
        seed,
        expected_version: version,
        groups: meta.map((m, i) => ({
          group_no: i + 1,
          tee_time: m.tee ? (zonedToUtc(data.date, m.tee, tz)?.toISOString() ?? null) : null,
          start_course: m.course.trim() || null,
        })),
      });
      setSheetId(saved.sheet_id);
      const at =
        revealMode === "scheduled"
          ? zonedToUtc(revealDate, revealTime, tz)?.toISOString()
          : undefined;
      await finalizeTeamSheet(saved.sheet_id, { mode: revealMode, at });
      // finalize_team_sheet가 version을 하나 더 올린다
      setVersion(saved.version + 1);
      setFinalized(true);
      setRevealed(revealMode !== "manual");
    } catch (e) {
      const name = e instanceof Error ? e.name : "";
      if (name === "CONFLICT_VERSION") {
        setErrorKey("groups.conflict");
        await reload().catch(() => undefined);
      } else {
        setErrorKey("groups.error");
      }
    } finally {
      setBusy(false);
    }
  }

  const header = (
    <ScreenHeader
      title={t("groups.title")}
      leading={{ kind: "back", label: t("groups.back"), onPress: back }}
    />
  );

  if (loadError || !data) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
        {header}
        <View style={{ padding: theme.space[4], gap: theme.space[3] }}>
          {loadError ? (
            <>
              <Banner tone="danger" message={t("groups.loadError")} />
              <Button
                label={t("groups.retry")}
                onPress={() => void reload().catch(() => setLoadError(true))}
              />
            </>
          ) : (
            <>
              <Skeleton height={theme.size.touchMin} />
              <Skeleton height={theme.size.touchMin * 4} />
              <Skeleton height={theme.size.touchMin * 4} />
            </>
          )}
        </View>
      </View>
    );
  }

  const dateLabel = formatDateLabel(data.date, locale);
  // 회원은 핸디를 모르고, 운영진은 공유할 때 핸디를 뺄 수 있다
  const showHandicap = data.allowed && shareHandicap;
  const shareSpread = showHandicap ? spread : null;
  const myRow = findMyGroup(rows, user?.id);

  const tr = (key: string, opts?: Record<string, unknown>) => t(key, opts ?? {});
  const buildText = () =>
    buildGroupsShareText(
      { clubName, title: data.title, dateLabel, rows, spread: shareSpread, timeLabel },
      tr,
    );
  const buildCard = (): CardImage => {
    const model = buildGroupCardModel(
      {
        clubName,
        title: data.title,
        subtitle: t("groups.share.cardSubtitle", {
          date: dateLabel,
          count: players.length,
          groups: teamCount,
        }),
        rows,
        spread: shareSpread,
        showHandicap,
        timeLabel,
      },
      tr,
    );
    return {
      ...groupCardSize(model),
      fileName: t("groups.share.fileName", { date: data.date }),
      title: t("groups.share.cardTitle", { title: data.title }),
      text: buildText(),
      draw: (ctx) => drawGroupCard(ctx, model),
    };
  };
  const share = (
    <ShareActions
      title={t("groups.share.cardTitle", { title: data.title })}
      buildText={buildText}
      buildCard={canRenderCardImage ? buildCard : undefined}
    />
  );

  const summaryLine = [
    data.title,
    dateLabel,
    t("groups.attending", { count: players.length }),
    t("groups.groupCount", { count: teamCount }),
  ].join(" · ");

  if (!data.allowed) {
    const ready = finalized && rows.some((r) => r.members.length > 0);
    return (
      <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
        {header}
        <ScrollView contentContainerStyle={{ padding: theme.space[4], gap: theme.space[3] }}>
          <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>{summaryLine}</Text>
          {!ready ? (
            <Card accessibilityLabel={t("groups.mine.notReady")}>
              <Text style={{ ...theme.text.body, color: theme.colors.ink }}>
                {t("groups.mine.notReady")}
              </Text>
            </Card>
          ) : (
            <>
              <Text
                accessibilityRole="header"
                style={{ ...theme.text.heading, color: theme.colors.ink }}
              >
                {t("groups.mine.title")}
              </Text>
              {myRow ? (
                <GroupCard
                  row={myRow}
                  summary={t("groups.memberCount", { count: myRow.members.length })}
                  metaLabel={compactGroupMeta(myRow.meta.tee, myRow.meta.course) || undefined}
                  showHandicap={false}
                  myUserId={user?.id}
                />
              ) : (
                <Banner message={t("groups.mine.notIn")} />
              )}
              <Text
                accessibilityRole="header"
                style={{ ...theme.text.heading, color: theme.colors.ink }}
              >
                {t("groups.mine.all")}
              </Text>
              {rows
                .filter((r) => r.no !== myRow?.no)
                .map((r) => (
                  <GroupCard
                    key={r.no}
                    row={r}
                    summary={t("groups.memberCount", { count: r.members.length })}
                    metaLabel={compactGroupMeta(r.meta.tee, r.meta.course) || undefined}
                    showHandicap={false}
                  />
                ))}
              {share}
            </>
          )}
        </ScrollView>
      </View>
    );
  }

  const sectionTitle = { ...theme.text.label, color: theme.colors.ink };
  const canFinalize =
    !busy &&
    unassigned.length === 0 &&
    oversized.length === 0 &&
    players.length >= MIN_GROUPS &&
    (revealMode !== "scheduled" || (isDate(revealDate) && isTime(revealTime)));

  async function onRevealNow() {
    if (!sheetId) return;
    setBusy(true);
    setErrorKey(null);
    try {
      await revealTeamSheet(sheetId);
      setRevealed(true);
    } catch {
      setErrorKey("groups.error");
    } finally {
      setBusy(false);
    }
  }
  const hint =
    players.length === 0
      ? t("groups.noGoing")
      : unassigned.length > 0
        ? t("groups.hintUnassigned", { count: unassigned.length })
        : oversized.length > 0
          ? t("groups.hintOversized", {
              groups: oversized.map((n) => t("groups.groupLabel", { n })).join(", "),
              size: groupSize,
            })
          : spread >= 3
            ? t("groups.balance.warn", { n: spread })
            : t("groups.balance.good", { n: spread });

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      {header}
      <ScrollView
        contentContainerStyle={{
          padding: theme.space[4],
          gap: theme.space[3],
          paddingBottom: theme.size.buttonLg * 3,
        }}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>{summaryLine}</Text>
        {finalized ? (
          <Card emphasized accessibilityLabel={t("groups.finalized")}>
            <View style={{ gap: theme.space[2] }}>
              <Text style={{ ...theme.text.heading, color: theme.colors.ink }}>
                {t("groups.finalized")}
              </Text>
              <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
                {t("groups.finalizedHint")}
              </Text>
              <View style={{ flexDirection: "row", alignItems: "center", gap: theme.space[2] }}>
                <Text style={{ ...theme.text.body, color: theme.colors.ink, flex: 1 }}>
                  {t("groups.share.showHandicap")}
                </Text>
                <Toggle
                  value={shareHandicap}
                  onValueChange={setShareHandicap}
                  accessibilityLabel={t("groups.share.showHandicap")}
                />
              </View>
              {share}
            </View>
          </Card>
        ) : null}
        {errorKey && !(players.length === 0 && errorKey === "groups.noGoing") ? (
          <Banner
            tone={
              errorKey === "groups.error" ||
              errorKey === "groups.balanceError" ||
              errorKey === "groups.addMemberError"
                ? "danger"
                : "warning"
            }
            message={t(errorKey)}
          />
        ) : null}
        {players.some((p) => p.handicap == null) ? (
          <Banner message={t("groups.provisionalHint")} />
        ) : null}

        <SegmentedControl
          value={mode}
          accessibilityLabel={t("groups.modeLabel")}
          onChange={(v) => {
            const next = v as Mode;
            setMode(next);
            if (next === "auto") void onAutoBalance(seed);
          }}
          options={[
            { value: "auto", label: t("groups.mode.auto") },
            { value: "manual", label: t("groups.mode.manual") },
          ]}
        />

        <View style={{ gap: theme.space[2] }}>
          <Text style={sectionTitle}>{t("groups.sizeTitle")}</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.space[2] }}>
            {Array.from(
              { length: MAX_GROUP_SIZE - MIN_GROUP_SIZE + 1 },
              (_, i) => MIN_GROUP_SIZE + i,
            ).map((n) => (
              <Chip
                key={n}
                label={t("groups.sizeOption", { n })}
                accessibilityLabel={t("groups.sizeOptionLabel", { n })}
                selected={groupSize === n}
                onPress={() => applySize(n)}
              />
            ))}
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: theme.space[2] }}>
            <Text style={{ ...theme.text.body, color: theme.colors.ink, flex: 1 }}>
              {t("groups.countTitle")}
            </Text>
            <Button
              label="−"
              variant="secondary"
              accessibilityLabel={t("groups.countLess")}
              disabled={teamCount <= 1}
              onPress={() => applyCount(teamCount - 1)}
            />
            <Text
              accessibilityLabel={t("groups.groupCount", { count: teamCount })}
              style={{
                ...theme.text.heading,
                color: theme.colors.ink,
                minWidth: theme.size.touchMin,
                textAlign: "center",
              }}
            >
              {t("groups.groupCount", { count: teamCount })}
            </Text>
            <Button
              label="+"
              variant="secondary"
              accessibilityLabel={t("groups.countMore")}
              disabled={teamCount >= MAX_GROUPS}
              onPress={() => applyCount(Math.min(MAX_GROUPS, teamCount + 1))}
            />
          </View>
          {!groupsFit(players.length, teamCount, groupSize) && players.length > 0 ? (
            <Text style={{ ...theme.text.caption, color: theme.colors.warning }}>
              {t("groups.sizeMismatch")}
            </Text>
          ) : null}
          {players.length === 0 ? <Banner message={t("groups.noGoing")} /> : null}
          <Button
            label={t("groups.addMember")}
            variant="secondary"
            disabled={addBusy}
            onPress={() => void openAddMembers()}
          />
        </View>

        <View style={{ gap: theme.space[2] }}>
          <Text style={sectionTitle}>{t("groups.constraints.title")}</Text>
          <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
            {t("groups.gender.title")}
          </Text>
          <SegmentedControl
            value={genderMix}
            accessibilityLabel={t("groups.gender.title")}
            onChange={(v) => setGenderMix(v as GenderMixOption)}
            options={[
              { value: "any", label: t("groups.gender.any") },
              { value: "same", label: t("groups.gender.same") },
              { value: "mixed", label: t("groups.gender.mixed") },
            ]}
          />
          {(() => {
            const unknownGender = players.filter(
              (p) => p.gender !== "male" && p.gender !== "female",
            ).length;
            if (unknownGender === 0) return null;
            const hint = t("groups.gender.unknownHint", { count: unknownGender });
            return (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={hint}
                onPress={() => router.push("/club/roster?genderMissing=1" as Href)}
              >
                <Banner message={hint} accessible={false} />
              </Pressable>
            );
          })()}
          {data.presets.length > 0 ? (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.space[2] }}>
              {data.presets.map((p) => (
                <Chip key={p.id} label={p.label} onPress={() => applyPreset(p.constraint_def)} />
              ))}
            </View>
          ) : null}
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.space[2] }}>
            {(["same", "diff", "fix_team", "captain"] as const).map((kind) => (
              <Chip
                key={kind}
                dashed
                label={t(`groups.constraints.add.${kind}`)}
                onPress={() => addConstraint(kind)}
              />
            ))}
          </View>
          {constraints.map((c) => {
            const name = (uid: string) =>
              players.find((p) => p.user_id === uid)?.name ?? t("groups.unknownMember");
            return (
              <Text key={c.key} style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
                {c.type === "same" || c.type === "diff"
                  ? t(`groups.constraints.line.${c.type}`, { a: name(c.a), b: name(c.b) })
                  : c.type === "fix_team"
                    ? t("groups.constraints.line.fix_team", {
                        name: name(c.player_id),
                        n: c.team_index + 1,
                      })
                    : t("groups.constraints.line.captain", { name: name(c.player_id) })}
              </Text>
            );
          })}
        </View>

        <TeeTimesCard
          firstTee={firstTee}
          onFirstTee={setFirstTee}
          interval={interval}
          intervalOptions={intervalOptions}
          onInterval={setIntervalMin}
          startMode={startMode}
          onStartMode={(m) => setStartMode(m)}
          splitMinGroups={startDefaults.splitMinGroups}
          fillPair={fillPair}
          meta={meta}
          onMeta={setGroupMeta}
          courseNames={courseNames}
          onFill={fillTees}
        />

        <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
          {t("groups.hint")}
        </Text>

        {rows.map((row, i) => {
          const avg = averages[i];
          return (
            <GroupCard
              key={row.no}
              row={row}
              summary={
                avg == null
                  ? t("groups.memberCount", { count: row.members.length })
                  : t("groups.avg", { avg: Math.round(avg * 10) / 10, count: row.members.length })
              }
              metaLabel={compactGroupMeta(row.meta.tee, row.meta.course) || undefined}
              genderSummary={summarizeGroupGender(row.members)}
              showHandicap
              selectedId={selected}
              onPressMember={(uid) => setSelected((cur) => (cur === uid ? null : uid))}
            />
          );
        })}

        <View
          style={{
            borderWidth: 1,
            borderStyle: "dashed",
            borderColor: theme.colors.lineStrong,
            borderRadius: theme.radius.md,
            padding: theme.space[3],
            gap: theme.space[2],
          }}
        >
          <Text style={sectionTitle}>
            {t("groups.unassignedCount", { count: unassigned.length })}
          </Text>
          {unassigned.map((p) => {
            const a11y = p.is_placeholder
              ? t("groups.addMemberPlaceholder", { name: p.name })
              : p.name;
            return (
              <Pressable
                key={p.user_id}
                accessibilityRole="button"
                accessibilityLabel={a11y}
                accessibilityState={{ selected: selected === p.user_id }}
                {...ariaPressed(selected === p.user_id)}
                onPress={() => setSelected((cur) => (cur === p.user_id ? null : p.user_id))}
                style={{
                  minHeight: theme.size.touchMin,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: theme.space[2],
                  paddingHorizontal: theme.space[2],
                  borderRadius: theme.radius.sm,
                  backgroundColor: selected === p.user_id ? theme.colors.brandSoft : "transparent",
                }}
              >
                <Text style={{ ...theme.text.body, color: theme.colors.ink, flex: 1 }}>
                  {p.name}
                </Text>
                {p.is_placeholder ? <Badge label={t("roster.badgeNotJoined")} /> : null}
              </Pressable>
            );
          })}
        </View>

        {mode === "auto" ? (
          <Button
            label={t("groups.reshuffle")}
            variant="soft"
            disabled={busy}
            onPress={() => void onAutoBalance(Math.floor(Math.random() * 1_000_000))}
          />
        ) : null}
      </ScrollView>

      {selected ? (
        <View
          accessibilityLabel={t("groups.moveTitle", {
            name: players.find((p) => p.user_id === selected)?.name ?? "",
          })}
          style={{
            padding: theme.space[3],
            gap: theme.space[2],
            backgroundColor: theme.colors.surface,
            borderTopWidth: 1,
            borderTopColor: theme.colors.line,
          }}
        >
          <Text style={{ ...theme.text.label, color: theme.colors.ink }}>
            {t("groups.moveTitle", {
              name: players.find((p) => p.user_id === selected)?.name ?? "",
            })}
          </Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.space[2] }}>
            {rows.map((r) => (
              <Chip
                key={r.no}
                label={t("groups.moveTo", { n: r.no })}
                selected={assignment[selected] === r.no}
                onPress={() => assignTo(r.no)}
              />
            ))}
            {assignment[selected] != null ? (
              <>
                <Chip label={t("groups.makeCaptain")} onPress={makeCaptain} />
                <Chip label={t("groups.unassign")} dashed onPress={() => assignTo(null)} />
              </>
            ) : null}
          </View>
        </View>
      ) : null}
      <BottomActionBar
        hint={hint}
        actions={[
          {
            label: finalized ? t("groups.refinalize") : t("groups.finalize"),
            disabled: !canFinalize,
            onPress: () => void onFinalize(),
            variant: "primary",
          },
        ]}
      >
        <RevealModePicker
          mode={revealMode}
          onMode={setRevealMode}
          date={revealDate}
          time={revealTime}
          onDate={setRevealDate}
          onTime={setRevealTime}
        />
        {finalized && !revealed ? (
          <Button
            label={t("groups.reveal.now")}
            variant="soft"
            disabled={busy || !sheetId}
            onPress={() => void onRevealNow()}
          />
        ) : null}
      </BottomActionBar>
      <GroupAddMembersSheet
        visible={addOpen}
        members={addable}
        busy={addBusy}
        onClose={() => setAddOpen(false)}
        onAdd={(memberId) => void addGoingMember(memberId)}
      />
    </View>
  );
}
