import { router, useFocusEffect, type Href } from "expo-router";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";

import { Badge } from "../../../ui/Badge";
import { Banner } from "../../../ui/Banner";
import { BottomSheet } from "../../../ui/BottomSheet";
import { LineIcon } from "../../../ui/LineIcon";
import { MenuRow, MenuSection } from "../../../ui/MenuList";
import { ScrollScreen } from "../../../ui/ScrollScreen";
import { useTheme } from "../../../ui/theme";
import { listAwardTypes } from "../../awards/api";
import { listSeries } from "../../events/api";
import { listPlaces } from "../../places/api";
import { activePlaces, defaultPlace } from "../../places/placeView";
import { getGolfStartDefaults, type GolfStartDefaults } from "../api";
import { useClubStore } from "../clubStore";
import { listClubMembers, type ClubMember } from "../membersApi";
import { BadmintonFormatsSettings, bmFormatsSummary } from "../components/BadmintonFormatsSettings";
import { GolfStartSettings } from "../components/GolfStartSettings";
import {
  SettlementClubSettings,
  settlementClubSummary,
} from "../components/SettlementClubSettings";
import { getBmSettings, type BmSettings } from "../gradesApi";
import {
  getClubSettlementSettings,
  type ClubSettlementSettingsRow,
} from "../../settlement/api";
import {
  getClubSettingsOverview,
  updateClubSettings,
  type ClubSettingsOverview,
  type ClubSettingsRow,
} from "../settingsApi";

type ChoiceKey =
  | "operation_mode"
  | "readonly_share"
  | "join_mode"
  | "invite_policy"
  | "require_real_name"
  | "require_bylaw_consent"
  | "team_making_policy"
  | "group_reveal_default"
  | "member_scorecard_ocr_enabled";

/** 줄을 누르면 고르는 설정과 선택지 (값 → 문구 키) */
const CHOICES: { [K in ChoiceKey]: { title: string; options: ClubSettingsRow[K][] } } = {
  operation_mode: { title: "operationMode", options: ["invite", "roster"] },
  readonly_share: { title: "readonlyShare", options: ["none", "cards", "link"] },
  join_mode: { title: "joinMode", options: ["auto", "approval"] },
  invite_policy: { title: "invitePolicy", options: ["admins_only", "all_members"] },
  require_real_name: { title: "requireRealName", options: [false, true] },
  require_bylaw_consent: { title: "requireBylawConsent", options: [false, true] },
  team_making_policy: {
    title: "teamMaking",
    options: ["admins_only", "admins_and_facilitators", "all_members"],
  },
  group_reveal_default: {
    title: "groupReveal",
    options: ["on_finalize", "scheduled", "manual"],
  },
  member_scorecard_ocr_enabled: {
    title: "memberScorecardOcr",
    options: [true, false],
  },
} as { [K in ChoiceKey]: { title: string; options: ClubSettingsRow[K][] } };

type Extras = {
  places: string | null;
  seriesCount: number | null;
  awardCount: number | null;
  golf: GolfStartDefaults | null;
  bm: BmSettings | null;
  settlement: ClubSettlementSettingsRow | null;
};

/** SCR-424 클럽 설정 — 목업 ClubSettings (T-007b ②): 고정 헤더 + 묶음별 줄 목록, 줄 오른쪽에 지금 값 */
export function ClubSettingsScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { activeClubId, clubs } = useClubStore();
  const activeRole = clubs.find((c) => c.id === activeClubId)?.role;
  const canEditSettlement = activeRole === "owner" || activeRole === "admin";
  const [overview, setOverview] = useState<ClubSettingsOverview | null>(null);
  const [extras, setExtras] = useState<Extras>({
    places: null,
    seriesCount: null,
    awardCount: null,
    golf: null,
    bm: null,
    settlement: null,
  });
  const [error, setError] = useState(false);
  const [sheet, setSheet] = useState<
    ChoiceKey | "golfStart" | "bmFormats" | "groupMaking" | "settlement" | null
  >(null);
  const [members, setMembers] = useState<ClubMember[]>([]);
  const [busy, setBusy] = useState(false);
  const onGolfError = useCallback(() => setError(true), []);
  const onBmError = useCallback(() => setError(true), []);
  const onSettlementError = useCallback(() => setError(true), []);

  useFocusEffect(
    useCallback(() => {
      if (!activeClubId) return;
      let alive = true;
      const keep =
        <T,>(apply: (value: T) => void) =>
        (value: T) => {
          if (alive) apply(value);
        };
      listClubMembers(activeClubId)
        .then(keep(setMembers))
        .catch(() => undefined);
      getClubSettingsOverview(activeClubId)
        .then(
          keep((next: ClubSettingsOverview) => {
            setOverview(next);
            if (next.club.sport === "golf")
              void getGolfStartDefaults(activeClubId)
                .then(keep((golf: GolfStartDefaults) => setExtras((e) => ({ ...e, golf }))))
                .catch(() => undefined);
            if (next.club.sport === "badminton")
              void getBmSettings(activeClubId)
                .then(keep((bm: BmSettings) => setExtras((e) => ({ ...e, bm }))))
                .catch(() => undefined);
            void getClubSettlementSettings(activeClubId)
              .then(
                keep((settlement: ClubSettlementSettingsRow) =>
                  setExtras((e) => ({ ...e, settlement })),
                ),
              )
              .catch(() => undefined);
          }),
        )
        .catch(keep(() => setError(true)));
      listPlaces(activeClubId)
        .then(
          keep((rows: Awaited<ReturnType<typeof listPlaces>>) => {
            const active = activePlaces(rows);
            const home = defaultPlace(rows);
            const places = home
              ? t("club.settings.placesDefault", { name: home.name })
              : active.length > 0
                ? t("club.settings.countPlaces", { count: active.length })
                : t("club.settings.placesNone");
            setExtras((e) => ({ ...e, places }));
          }),
        )
        .catch(() => undefined);
      listSeries(activeClubId, new Date())
        .then(keep((rows: unknown[]) => setExtras((e) => ({ ...e, seriesCount: rows.length }))))
        .catch(() => undefined);
      listAwardTypes(activeClubId)
        .then(
          keep((rows: { active: boolean }[]) =>
            setExtras((e) => ({ ...e, awardCount: rows.filter((r) => r.active).length })),
          ),
        )
        .catch(() => undefined);
      return () => {
        alive = false;
      };
    }, [activeClubId, t]),
  );

  async function choose<K extends ChoiceKey>(key: K, value: ClubSettingsRow[K]) {
    if (!activeClubId || !overview) return;
    setSheet(null);
    if (overview.settings[key] === value) return;
    setBusy(true);
    setError(false);
    try {
      const settings = await updateClubSettings(activeClubId, { [key]: value });
      setOverview({ ...overview, settings });
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  async function savePairing(patch: { group_makers?: string[]; match_chair_ids?: string[] }) {
    if (!activeClubId || !overview) return;
    setBusy(true);
    setError(false);
    try {
      const settings = await updateClubSettings(activeClubId, patch);
      setOverview({ ...overview, settings });
      if (patch.match_chair_ids) {
        const chairs = new Set(patch.match_chair_ids);
        setMembers((rows) => rows.map((m) => ({ ...m, match_chair: chairs.has(m.user_id) })));
      }
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  const s = overview?.settings;
  const isGolf = overview?.club.sport === "golf";
  const isBadminton = overview?.club.sport === "badminton";
  const showPairing = isGolf;
  const chairCount = members.filter((m) => m.match_chair).length;
  const makerCount = s?.group_makers.length ?? 0;
  const pairingSummary =
    chairCount === 0 && makerCount === 0
      ? t("club.settings.groupMaking.adminsOnly")
      : t("club.settings.groupMaking.summary", { chairs: chairCount, makers: makerCount });
  const golf = extras.golf;
  const bm = extras.bm;
  const optionLabel = (key: ChoiceKey, value: unknown) =>
    t(`club.settings.values.${key}.${String(value)}`);
  const choiceRow = (key: ChoiceKey, last = false) => (
    <MenuRow
      title={t(`club.settings.${CHOICES[key].title}`)}
      value={s ? optionLabel(key, s[key]) : undefined}
      onPress={s && !busy ? () => setSheet(key) : undefined}
      last={last}
    />
  );
  const soon = t("club.menu.soon");
  const go = (href: Href) => () => router.push(href);
  const sportLabel = isGolf
    ? t("club.create.sportGolf")
    : isBadminton
      ? t("club.create.sportBadminton")
      : t("club.create.sportJokgu");

  return (
    <ScrollScreen
      title={t("club.settings.title")}
      backLabel={t("me.back")}
      fallbackHref={"/club" as Href}
    >
      {error ? <Banner tone="danger" message={t("club.settings.error")} /> : null}

      <MenuSection title={t("club.settings.groups.basic")}>
        <MenuRow
          title={t("club.settings.nameEmblem")}
          value={overview?.club.name}
          onPress={go("/club/info")}
        />
        <MenuRow title={t("club.settings.editHome")} onPress={go("/club/edit-home")} />
        <MenuRow
          title={t("club.settings.sportRegion")}
          value={
            overview ? [sportLabel, overview.club.region].filter(Boolean).join(" · ") : undefined
          }
          onPress={go("/club/info")}
          last
        />
      </MenuSection>

      <MenuSection title={t("club.settings.groups.operation")}>
        {choiceRow("operation_mode")}
        <MenuRow
          title={t("club.settings.termTitles")}
          value={
            overview
              ? [overview.termName, t("club.settings.titleCount", { count: overview.titleCount })]
                  .filter(Boolean)
                  .join(" · ")
              : undefined
          }
          onPress={go("/club/terms")}
        />
        {choiceRow("readonly_share", true)}
      </MenuSection>

      <MenuSection title={t("club.settings.groups.join")}>
        {choiceRow("join_mode")}
        {choiceRow("invite_policy")}
        {choiceRow("require_real_name")}
        {choiceRow("require_bylaw_consent")}
        <MenuRow title={t("club.settings.bylawVote")} onPress={go("/bylaws/vote/new")} />
        <MenuRow title={t("club.settings.bylawConsent")} onPress={go("/bylaws/consent")} />
        <MenuRow
          title={t("club.settings.visibility")}
          value={s ? t(`club.settings.visibilityValue.${s.visibility}`) : undefined}
          soonLabel={soon}
          last
        />
      </MenuSection>

      <MenuSection title={t("club.settings.groups.events")}>
        <MenuRow
          title={t("club.settings.places")}
          value={extras.places ?? undefined}
          onPress={go("/club/places")}
        />
        <MenuRow
          title={t("club.settings.series")}
          value={
            extras.seriesCount == null
              ? undefined
              : t("club.settings.countItems", { count: extras.seriesCount })
          }
          onPress={go("/club/series")}
          last={!isGolf}
        />
        {isGolf ? (
          <>
            <MenuRow
              title={t("club.settings.golfStart.title")}
              value={
                golf
                  ? t("club.settings.golfStart.summary", {
                      n: golf.teeIntervalMin,
                      out: golf.courseLabels[0],
                      in: golf.courseLabels[1],
                    })
                  : undefined
              }
              onPress={() => setSheet("golfStart")}
            />
            {choiceRow("member_scorecard_ocr_enabled", true)}
          </>
        ) : null}
      </MenuSection>

      <MenuSection title={t("club.settings.groups.settlement")}>
        <MenuRow
          title={t("club.settings.settlement.menu")}
          value={settlementClubSummary(extras.settlement, (key, opts) =>
            String(t(key, opts as never)),
          )}
          onPress={() => setSheet("settlement")}
          last
        />
      </MenuSection>

      <MenuSection title={t("club.settings.groups.games")}>
        {isGolf ? (
          <MenuRow title={t("club.settings.handicap")} onPress={go("/club/handicap-policy")} />
        ) : isBadminton ? (
          <>
            <MenuRow
              title={t("club.settings.bmFormats.title")}
              value={
                bm
                  ? bmFormatsSummary(
                      bm.bm_formats,
                      t("club.settings.bmFormats.empty"),
                      (first, more) => t("club.settings.bmFormats.summary", { first, more }),
                    )
                  : undefined
              }
              onPress={() => setSheet("bmFormats")}
            />
            <MenuRow
              title={t("club.settings.bmGrades")}
              value={
                bm ? t("club.settings.bmGradesValue", { count: bm.bm_grades.length }) : undefined
              }
              onPress={go("/club/grades")}
            />
          </>
        ) : (
          <>
            <MenuRow
              title={t("club.settings.jokguRules")}
              value={
                s
                  ? t("club.settings.jokguRulesValue", {
                      points: s.jokgu_points_per_set,
                      sets: s.jokgu_sets_to_win,
                    })
                  : undefined
              }
              soonLabel={soon}
            />
            {choiceRow("team_making_policy")}
          </>
        )}
        {showPairing ? (
          <>
            <MenuRow
              title={t("club.settings.groupMaking.title")}
              value={s ? pairingSummary : undefined}
              onPress={s && !busy ? () => setSheet("groupMaking") : undefined}
            />
            {choiceRow("group_reveal_default")}
          </>
        ) : null}
        <MenuRow
          title={t("club.settings.autoConfirm")}
          value={s ? t("club.settings.hours", { count: s.auto_confirm_hours }) : undefined}
          soonLabel={soon}
        />
        <MenuRow
          title={t("club.settings.awards")}
          value={
            extras.awardCount == null
              ? undefined
              : t("club.settings.countItems", { count: extras.awardCount })
          }
          onPress={go("/club/awards")}
        />
        <MenuRow title={t("club.settings.localRules")} onPress={go("/rules/local/edit")} />
        <MenuRow title={t("storage.menu")} onPress={go("/storage")} last />
      </MenuSection>

      <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
        {t("club.settings.footer")}
      </Text>

      {(Object.keys(CHOICES) as ChoiceKey[]).map((key) => (
        <BottomSheet
          key={key}
          visible={sheet === key}
          title={t(`club.settings.${CHOICES[key].title}`)}
          closeLabel={t("club.settings.close")}
          onClose={() => setSheet(null)}
        >
          <View accessibilityRole="radiogroup">
            {CHOICES[key].options.map((option, i) => {
              const checked = s?.[key] === option;
              const label = optionLabel(key, option);
              return (
                <Pressable
                  key={String(option)}
                  accessibilityRole="radio"
                  accessibilityLabel={label}
                  accessibilityState={{ checked }}
                  aria-checked={checked}
                  onPress={() => void choose(key, option as never)}
                  style={{
                    minHeight: theme.size.touchMin + theme.space[1],
                    flexDirection: "row",
                    alignItems: "center",
                    gap: theme.space[3],
                    borderTopWidth: i === 0 ? 0 : 1,
                    borderTopColor: theme.colors.line,
                  }}
                >
                  <Text style={{ ...theme.text.body, color: theme.colors.ink, flex: 1 }}>
                    {label}
                  </Text>
                  {checked ? <LineIcon name="check" color={theme.colors.brand} /> : null}
                </Pressable>
              );
            })}
          </View>
        </BottomSheet>
      ))}

      {isGolf && activeClubId ? (
        <BottomSheet
          visible={sheet === "golfStart"}
          title={t("club.settings.golfStart.title")}
          closeLabel={t("club.settings.close")}
          onClose={() => setSheet(null)}
        >
          <GolfStartSettings
            clubId={activeClubId}
            onError={onGolfError}
            onChange={(next) => setExtras((e) => ({ ...e, golf: next }))}
          />
        </BottomSheet>
      ) : null}

      {showPairing && activeClubId ? (
        <BottomSheet
          visible={sheet === "groupMaking"}
          title={t("club.settings.groupMaking.title")}
          closeLabel={t("club.settings.close")}
          onClose={() => setSheet(null)}
        >
          <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
            {t("club.settings.groupMaking.hint")}
          </Text>
          {members.map((m, i) => {
            const makerOn = Boolean(s?.group_makers.includes(m.user_id));
            return (
              <View
                key={m.user_id}
                style={{
                  borderTopWidth: i === 0 ? 0 : 1,
                  borderTopColor: theme.colors.line,
                  paddingVertical: theme.space[2],
                  gap: theme.space[2],
                }}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: theme.space[2], flexWrap: "wrap" }}>
                  <Text style={{ ...theme.text.body, color: theme.colors.ink }}>{m.name}</Text>
                  {m.is_placeholder ? (
                    <Badge label={t("roster.badgeNotJoined")} variant="warning-soft" />
                  ) : null}
                </View>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.space[2] }}>
                  <Pressable
                    accessibilityRole="switch"
                    accessibilityLabel={t("club.settings.groupMaking.chairOf", { name: m.name })}
                    accessibilityState={{ checked: m.match_chair, disabled: busy }}
                    onPress={() => {
                      if (busy || !s) return;
                      const next = members
                        .filter((row) =>
                          row.user_id === m.user_id ? !row.match_chair : row.match_chair,
                        )
                        .map((row) => row.user_id);
                      void savePairing({ match_chair_ids: next });
                    }}
                    style={{ minHeight: theme.size.touchMin, justifyContent: "center" }}
                  >
                    <Text
                      style={{
                        ...theme.text.label,
                        color: m.match_chair ? theme.colors.brand : theme.colors.inkMuted,
                      }}
                    >
                      {t("club.settings.groupMaking.chair")}
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="switch"
                    accessibilityLabel={t("club.settings.groupMaking.makerOf", { name: m.name })}
                    accessibilityState={{ checked: makerOn, disabled: busy }}
                    onPress={() => {
                      if (busy || !s) return;
                      const set = new Set(s.group_makers);
                      if (set.has(m.user_id)) set.delete(m.user_id);
                      else set.add(m.user_id);
                      void savePairing({ group_makers: [...set] });
                    }}
                    style={{ minHeight: theme.size.touchMin, justifyContent: "center" }}
                  >
                    <Text
                      style={{
                        ...theme.text.label,
                        color: makerOn ? theme.colors.brand : theme.colors.inkMuted,
                      }}
                    >
                      {t("club.settings.groupMaking.maker")}
                    </Text>
                  </Pressable>
                </View>
              </View>
            );
          })}
        </BottomSheet>
      ) : null}

      {isBadminton && activeClubId ? (
        <BottomSheet
          visible={sheet === "bmFormats"}
          title={t("club.settings.bmFormats.title")}
          closeLabel={t("club.settings.close")}
          onClose={() => setSheet(null)}
        >
          <BadmintonFormatsSettings
            clubId={activeClubId}
            onError={onBmError}
            onChange={(next) => setExtras((e) => ({ ...e, bm: next }))}
          />
        </BottomSheet>
      ) : null}

      {activeClubId ? (
        <BottomSheet
          visible={sheet === "settlement"}
          title={t("club.settings.settlement.menu")}
          closeLabel={t("club.settings.close")}
          onClose={() => setSheet(null)}
        >
          <SettlementClubSettings
            clubId={activeClubId}
            editable={canEditSettlement}
            onError={onSettlementError}
            onChange={(next) => setExtras((e) => ({ ...e, settlement: next }))}
          />
        </BottomSheet>
      ) : null}
    </ScrollScreen>
  );
}
