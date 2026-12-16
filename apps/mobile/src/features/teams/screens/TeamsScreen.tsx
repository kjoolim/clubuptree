import { router, useLocalSearchParams, type Href } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, Text, View } from "react-native";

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
import { Banner } from "../../../ui/Banner";
import { BottomActionBar } from "../../../ui/BottomActionBar";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { ScreenHeader } from "../../../ui/ScreenHeader";
import { SegmentedControl } from "../../../ui/SegmentedControl";
import { Skeleton } from "../../../ui/Skeleton";
import { useTheme } from "../../../ui/theme";
import { fontFamily } from "../../../ui/tokens";
import { useClubStore } from "../../club/clubStore";
import { listClubMembers } from "../../club/membersApi";
import { getClubSettingsOverview } from "../../club/settingsApi";
import { getEventDetail } from "../../events/rsvpApi";
import { getJokguClubRules } from "../../matches/api";
import { drawGroupCard, groupCardSize } from "../../share/groupCard";
import { ShareActions } from "../../share/ShareActions";
import {
  canMakeTeams,
  finalizeTeamSheet,
  revealTeamSheet,
  invokeTeamsBalance,
  listEventPlayers,
  listTeamRatings,
  loadTeamSheet,
  saveTeamSheet,
  subscribeTeamsChannel,
} from "../api";
import { RevealModePicker, type GroupRevealMode } from "../components/RevealModePicker";
import { TeamTile } from "../components/TeamTile";
import {
  buildTeamCardModel,
  buildTeamPlayers,
  buildTeamRows,
  buildTeamsShareText,
  formatRating,
  SPREAD_WARN,
  teamSpread,
  teamSymbol,
  type TeamPlayer,
} from "../teamsForm";
import { useDragAssign } from "../useDragAssign";

type Mode = "auto" | "manual" | "draft";

type Loaded = {
  title: string;
  /** 사용자 타임존의 일정 날짜 'YYYY-MM-DD' */
  date: string;
  players: TeamPlayer[];
  playersPerSide: number;
  allowed: boolean;
  /** 편집자 표시용 이름 (운영진만 읽는다) */
  names: Record<string, string>;
};

/** 0 = 아직 안 정한 회원 */
const UNASSIGNED = 0;

function pairs<T>(list: T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += 2) out.push(list.slice(i, i + 2));
  return out;
}

/** SCR-205 족구 편짜기 (FR-B22·B25, FLOW-03). 편짜기 권한이 없으면 확정된 편성만 본다 */
export function TeamsScreen() {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const { user } = useAuth();
  const { id } = useLocalSearchParams<{ id: string }>();
  const clubName = useClubStore((s) => s.clubs.find((c) => c.id === s.activeClubId)?.name ?? "");
  const tz = deviceTimeZone();
  const locale = i18n?.language ?? "ko";

  const [data, setData] = useState<Loaded | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [mode, setMode] = useState<Mode>("manual");
  const [assignment, setAssignment] = useState<Record<string, number | null>>({});
  const [selected, setSelected] = useState<string | null>(null);
  const [teamCount, setTeamCount] = useState(2);
  const [sheetId, setSheetId] = useState<string | undefined>();
  const [version, setVersion] = useState(1);
  const [seed, setSeed] = useState<number | undefined>();
  const [finalized, setFinalized] = useState(false);
  const [revealMode, setRevealMode] = useState<GroupRevealMode>("on_finalize");
  const [revealDate, setRevealDate] = useState("");
  const [revealTime, setRevealTime] = useState("19:00");
  const [revealed, setRevealed] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [viewers, setViewers] = useState<string[]>([]);
  const channel = useRef<{ notifySaved: () => void } | null>(null);
  const busyRef = useRef(false);
  busyRef.current = busy;

  const reload = useCallback(async () => {
    if (!id) return;
    setLoadError(false);
    const [detail, allowed, sheet, eventPlayers] = await Promise.all([
      getEventDetail(id),
      canMakeTeams(id),
      loadTeamSheet(id),
      listEventPlayers(id),
    ]);
    const clubId = detail.event.club_id;
    const [ratings, rules, members] = await Promise.all([
      listTeamRatings(clubId),
      getJokguClubRules(clubId),
      allowed ? listClubMembers(clubId) : Promise.resolve([]),
    ]);
    const players = buildTeamPlayers(eventPlayers, ratings);
    if (allowed) {
      const overview = await getClubSettingsOverview(clubId).catch(() => null);
      if (overview) setRevealMode(overview.settings.group_reveal_default);
    }
    const local = utcToZoned(detail.event.starts_at, tz);
    setRevealDate(local.date);
    setRevealTime(local.time);
    setData({
      title: detail.event.title,
      date: local.date,
      players,
      playersPerSide: rules.playersPerSide,
      allowed,
      names: Object.fromEntries(members.map((m) => [m.user_id, m.name])),
    });
    const next: Record<string, number | null> = Object.fromEntries(
      players.map((p) => [p.user_id, null]),
    );
    if (sheet) {
      setSheetId(sheet.id);
      setVersion(sheet.version);
      setMode((sheet.mode as Mode) || "manual");
      setSeed(sheet.seed ?? undefined);
      setTeamCount(sheet.team_count);
      setFinalized(sheet.status === "final");
      setRevealed(Boolean(sheet.revealed_at));
      for (const s of (sheet.team_slots ?? []) as { user_id: string; team_no: number }[]) {
        if (s.user_id in next) next[s.user_id] = s.team_no;
      }
    }
    setAssignment(next);
  }, [id, tz]);

  useEffect(() => {
    void reload().catch(() => setLoadError(true));
  }, [reload]);

  // 05_API §4: 편짜기 편집자 표시(Presence)와 저장 알림. 편짜기 권한이 있는 사람만 들어온다
  const allowed = data?.allowed ?? false;
  useEffect(() => {
    if (!id || !user?.id || !allowed) return;
    const sub = subscribeTeamsChannel(id, user.id, {
      onViewers: setViewers,
      onSaved: () => {
        if (busyRef.current) return;
        setErrorKey("teams.reloaded");
        void reload().catch(() => setLoadError(true));
      },
    });
    channel.current = sub;
    return () => {
      channel.current = null;
      sub.close();
    };
  }, [id, user?.id, allowed, reload]);

  const players = useMemo(() => data?.players ?? [], [data]);
  const rows = useMemo(
    () => buildTeamRows(players, assignment, teamCount),
    [players, assignment, teamCount],
  );
  const spread = teamSpread(rows);
  const unassigned = players.filter((p) => assignment[p.user_id] == null);

  const moveTo = useCallback((userId: string, zone: number) => {
    setAssignment((prev) => ({ ...prev, [userId]: zone === UNASSIGNED ? null : zone }));
    setSelected(null);
    setMode((m) => (m === "auto" ? "manual" : m));
  }, []);
  const drag = useDragAssign(moveTo);

  function back() {
    if (router.canGoBack()) router.back();
    else if (id) router.replace(`/event/${id}` as Href);
  }

  async function onAutoBalance(nextSeed?: number) {
    if (!id) return;
    setBusy(true);
    setErrorKey(null);
    try {
      const result = await invokeTeamsBalance({
        event_id: id,
        team_count: teamCount,
        player_ids: players.map((p) => p.user_id),
        seed: nextSeed,
      });
      setSeed(result.seed);
      const next: Record<string, number | null> = Object.fromEntries(
        players.map((p) => [p.user_id, null]),
      );
      for (const team of result.teams) {
        for (const uid of team.player_ids) next[uid] = team.team_no;
      }
      setAssignment(next);
      setSelected(null);
      setMode("auto");
    } catch {
      setErrorKey("teams.error");
    } finally {
      setBusy(false);
    }
  }

  async function onFinalize() {
    if (!id) return;
    setBusy(true);
    setErrorKey(null);
    try {
      const slots = Object.entries(assignment)
        .filter(([, team]) => team != null)
        .map(([user_id, team_no]) => ({ user_id, team_no: team_no! }));
      const saved = await saveTeamSheet({
        sheet_id: sheetId,
        event_id: id,
        mode,
        team_count: teamCount,
        slots,
        seed,
        expected_version: version,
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
      channel.current?.notifySaved();
    } catch (e) {
      if (e instanceof Error && e.name === "CONFLICT_VERSION") {
        setErrorKey("teams.conflict");
        await reload().catch(() => undefined);
      } else {
        setErrorKey("teams.error");
      }
    } finally {
      setBusy(false);
    }
  }

  const viewerNames = viewers.map((uid) => data?.names[uid]).filter((n): n is string => !!n);
  const presenceText =
    viewers.length === 0
      ? null
      : viewerNames.length === 0
        ? t("teams.viewing.anon", { count: viewers.length })
        : viewers.length === 1
          ? t("teams.viewing.one", { name: viewerNames[0] })
          : t("teams.viewing.many", { name: viewerNames[0], count: viewers.length - 1 });

  const header = (
    <ScreenHeader
      title={t("teams.title", { games: 1 })}
      subtitle={
        data ? `${data.title} · ${t("teams.attending", { count: players.length })}` : undefined
      }
      leading={{ kind: "back", label: t("teams.back"), onPress: back }}
      aside={
        presenceText ? (
          <View
            accessibilityRole="text"
            accessibilityLabel={presenceText}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: theme.space[1],
              paddingHorizontal: theme.space[2],
              paddingVertical: theme.space[1],
              marginRight: theme.space[2],
              borderRadius: theme.radius.pill,
              backgroundColor: theme.colors.surfaceAlt,
            }}
          >
            <View
              style={{
                width: theme.space[2],
                height: theme.space[2],
                borderRadius: theme.radius.pill,
                backgroundColor: theme.colors.success,
              }}
            />
            <Text
              style={{
                ...theme.text.caption,
                fontFamily: fontFamily.semibold,
                color: theme.colors.ink,
              }}
            >
              {presenceText}
            </Text>
          </View>
        ) : undefined
      }
    />
  );

  if (loadError || !data) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
        {header}
        <View style={{ padding: theme.space[4], gap: theme.space[3] }}>
          {loadError ? (
            <>
              <Banner tone="danger" message={t("teams.loadError")} />
              <Button
                label={t("teams.retry")}
                onPress={() => void reload().catch(() => setLoadError(true))}
              />
            </>
          ) : (
            <>
              <Skeleton height={theme.size.touchMin} />
              <Skeleton height={theme.size.touchMin * 3} />
              <Skeleton height={theme.size.touchMin * 3} />
            </>
          )}
        </View>
      </View>
    );
  }

  const editable = data.allowed;
  const dateLabel = formatDateLabel(data.date, locale);
  const tr = (key: string, opts?: Record<string, unknown>) => t(key, opts ?? {});
  const buildText = () =>
    buildTeamsShareText({ clubName, title: data.title, dateLabel, rows, locale }, tr);
  const buildCard = (): CardImage => {
    const model = buildTeamCardModel(
      {
        clubName,
        title: data.title,
        subtitle: t("teams.share.cardSubtitle", {
          date: dateLabel,
          count: players.length,
          teams: teamCount,
        }),
        rows,
        locale,
      },
      tr,
    );
    return {
      ...groupCardSize(model),
      fileName: t("teams.share.fileName", { date: data.date }),
      title: t("teams.share.cardTitle", { title: data.title }),
      text: buildText(),
      draw: (ctx) => drawGroupCard(ctx, model),
    };
  };
  const share = (
    <ShareActions
      title={t("teams.share.cardTitle", { title: data.title })}
      buildText={buildText}
      buildCard={canRenderCardImage ? buildCard : undefined}
    />
  );

  const ratingText = (p: TeamPlayer) =>
    p.shown != null ? formatRating(p.shown, locale) : t("teams.provisional");
  const tile = (p: TeamPlayer, inTeam: boolean) => (
    <TeamTile
      key={p.user_id}
      name={p.name}
      rating={ratingText(p)}
      notJoinedLabel={p.is_placeholder ? t("roster.badgeNotJoined") : undefined}
      accessibilityLabel={
        p.is_placeholder
          ? `${t("teams.tileLabel", { name: p.name, rating: ratingText(p) })}, ${t("roster.badgeNotJoined")}`
          : t("teams.tileLabel", { name: p.name, rating: ratingText(p) })
      }
      selected={selected === p.user_id}
      inTeam={inTeam}
      editable={editable && !busy}
      onPress={() => setSelected((cur) => (cur === p.user_id ? null : p.user_id))}
      onDragStart={() => {
        setSelected(null);
        drag.start(p.user_id);
      }}
      onDragMove={drag.move}
      onDragEnd={(point) => drag.end(p.user_id, point)}
    />
  );
  const grid = (list: TeamPlayer[], inTeam: boolean) =>
    pairs(list).map((pair) => (
      <View
        key={pair[0]!.user_id}
        style={{
          flexDirection: "row",
          gap: theme.space[2],
          zIndex: pair.some((p) => p.user_id === drag.dragging) ? 1 : 0,
        }}
      >
        {pair.map((p) => tile(p, inTeam))}
        {pair.length === 1 ? <View style={{ flex: 1 }} /> : null}
      </View>
    ));
  const zoneStyle = (zone: number, holdsDragged: boolean, idle: string) => ({
    zIndex: holdsDragged ? 1 : 0,
    borderColor: drag.hover === zone ? theme.colors.brand : idle,
  });

  const selectedTeam = selected ? (assignment[selected] ?? null) : null;
  const selectedName = players.find((p) => p.user_id === selected)?.name ?? "";
  const canFinalize =
    editable &&
    !busy &&
    unassigned.length === 0 &&
    players.length >= 2 &&
    (revealMode !== "scheduled" || (isDate(revealDate) && isTime(revealTime)));

  async function onRevealNow() {
    if (!sheetId) return;
    setBusy(true);
    setErrorKey(null);
    try {
      await revealTeamSheet(sheetId);
      setRevealed(true);
    } catch {
      setErrorKey("teams.error");
    } finally {
      setBusy(false);
    }
  }
  // 참석 0명이면 "균형 좋음"을 숨긴다 (실사용 점검)
  const status =
    players.length === 0
      ? undefined
      : unassigned.length > 0
        ? {
            text: t("teams.status.unassigned", { count: unassigned.length }),
            tone: "muted" as const,
          }
        : spread >= SPREAD_WARN
          ? { text: t("teams.balance.warn", { n: spread }), tone: "warning" as const }
          : { text: t("teams.balance.good", { n: spread }), tone: "success" as const };

  const finalizedCard = finalized ? (
    <Card emphasized accessibilityLabel={t("teams.finalized")}>
      <View style={{ gap: theme.space[2] }}>
        <Text style={{ ...theme.text.heading, color: theme.colors.ink }}>
          {t("teams.finalized")}
        </Text>
        <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
          {t("teams.finalizedHint")}
        </Text>
        {share}
      </View>
    </Card>
  ) : null;

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      {header}
      <ScrollView
        scrollEnabled={drag.dragging == null}
        contentContainerStyle={{
          padding: theme.space[4],
          gap: theme.space[3],
          paddingBottom: editable ? theme.size.buttonLg * 3 : theme.space[4],
        }}
      >
        {errorKey ? (
          <Banner tone={errorKey === "teams.error" ? "danger" : "warning"} message={t(errorKey)} />
        ) : null}
        {!editable && !finalized ? (
          <Card accessibilityLabel={t("teams.notReady")}>
            <Text style={{ ...theme.text.body, color: theme.colors.ink }}>
              {t("teams.notReady")}
            </Text>
          </Card>
        ) : null}

        {editable ? (
          <>
            <SegmentedControl
              value={mode}
              accessibilityLabel={t("teams.modeLabel")}
              disabled={busy}
              onChange={(v) => {
                const next = v as Mode;
                setMode(next);
                if (next === "auto") void onAutoBalance(seed);
              }}
              options={[
                { value: "auto", label: t("teams.mode.auto") },
                { value: "manual", label: t("teams.mode.manual") },
                { value: "draft", label: t("teams.mode.draft") },
              ]}
            />
            <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
              {t("teams.hint", { players: data.playersPerSide, teams: teamCount })}
            </Text>
          </>
        ) : null}

        {editable || finalized
          ? rows.map((row) => (
              <View
                key={row.no}
                ref={drag.zoneRef(row.no)}
                accessibilityLabel={t("teams.teamLabel", { n: row.no })}
                style={{
                  backgroundColor: theme.colors.surface,
                  borderRadius: theme.radius.md,
                  borderWidth: 2,
                  padding: theme.space[3],
                  gap: theme.space[2],
                  ...zoneStyle(
                    row.no,
                    row.members.some((m) => m.user_id === drag.dragging),
                    theme.colors.surface,
                  ),
                }}
              >
                <View
                  style={{
                    flexDirection: "row",
                    justifyContent: "space-between",
                    alignItems: "baseline",
                  }}
                >
                  <Text
                    accessibilityRole="header"
                    style={{
                      ...theme.text.bodyStrong,
                      fontFamily: fontFamily.bold,
                      color: theme.colors.ink,
                    }}
                  >
                    {teamSymbol(row.no)} {t("teams.teamLabel", { n: row.no })}
                  </Text>
                  <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
                    {t("teams.avgPrefix")}{" "}
                    <Text
                      style={{
                        fontFamily: fontFamily.bold,
                        color: theme.colors.ink,
                        fontVariant: ["tabular-nums"],
                      }}
                    >
                      {row.average != null ? formatRating(row.average, locale) : "–"}
                    </Text>
                    {" · "}
                    {t("teams.memberCount", { count: row.members.length })}
                  </Text>
                </View>
                {row.members.length > 0 ? (
                  grid(row.members, true)
                ) : (
                  <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
                    {t("teams.dropHere")}
                  </Text>
                )}
              </View>
            ))
          : null}

        {editable ? (
          <View
            ref={drag.zoneRef(UNASSIGNED)}
            style={{
              borderWidth: 1.5,
              borderStyle: "dashed",
              borderRadius: theme.radius.md,
              padding: theme.space[3],
              gap: theme.space[2],
              ...zoneStyle(
                UNASSIGNED,
                unassigned.some((p) => p.user_id === drag.dragging),
                theme.colors.lineStrong,
              ),
              ...(drag.hover === UNASSIGNED ? { backgroundColor: theme.colors.brandSoft } : null),
            }}
          >
            <Text style={{ ...theme.text.label, color: theme.colors.ink }}>
              {t("teams.unassignedCount", { count: unassigned.length })}
            </Text>
            {grid(unassigned, false)}
            {selected ? (
              <View
                accessibilityLabel={t("teams.moveTitle", { name: selectedName })}
                style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.space[2] }}
              >
                {rows
                  .filter((r) => r.no !== selectedTeam)
                  .map((r) => (
                    <View key={r.no} style={{ flexGrow: 1, flexBasis: "40%" }}>
                      <Button
                        label={`${teamSymbol(r.no)} ${t("teams.moveTo", { n: r.no })}`}
                        accessibilityLabel={t("teams.moveToLabel", { name: selectedName, n: r.no })}
                        onPress={() => moveTo(selected, r.no)}
                      />
                    </View>
                  ))}
                {selectedTeam != null ? (
                  <View style={{ flexGrow: 1, flexBasis: "40%" }}>
                    <Button
                      label={t("teams.moveOut")}
                      variant="secondary"
                      accessibilityLabel={t("teams.moveOutLabel", { name: selectedName })}
                      onPress={() => moveTo(selected, UNASSIGNED)}
                    />
                  </View>
                ) : null}
              </View>
            ) : null}
          </View>
        ) : null}

        {editable && mode === "auto" ? (
          <Button
            label={t("teams.reshuffle")}
            variant="soft"
            disabled={busy}
            onPress={() => void onAutoBalance(Math.floor(Math.random() * 1_000_000))}
          />
        ) : null}
        {finalizedCard}
      </ScrollView>
      {editable ? (
        <BottomActionBar
          status={status}
          actions={[
            {
              label: finalized ? t("teams.refinalize") : t("teams.finalize"),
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
      ) : null}
    </View>
  );
}
