import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";

import { Badge } from "../../../ui/Badge";
import { Chip } from "../../../ui/Chip";
import { SearchField } from "../../../ui/SearchField";
import { SegmentedControl } from "../../../ui/SegmentedControl";
import { useTheme } from "../../../ui/theme";
import { fontFamily } from "../../../ui/tokens";
import {
  countRsvpRoster,
  filterRsvpRoster,
  groupRsvpRoster,
  RSVP_ROSTER_BUCKETS,
  rsvpRosterTotal,
  type RsvpRosterFilter,
} from "../eventRsvpRosterView";
import type { EventRsvpRosterMember, RsvpStatus } from "../rsvpApi";

type Answer = Exclude<RsvpStatus, "waitlist">;

type Props = {
  members: EventRsvpRosterMember[];
  busy?: boolean;
  disabled?: boolean;
  onChange: (memberId: string, status: Answer) => void;
};

const FILTERS: RsvpRosterFilter[] = ["all", ...RSVP_ROSTER_BUCKETS];

/** SCR-102 참석 현황 — 운영진이 활성 전체 회원(명부 포함) 응답을 고친다 (CLU-210, FR-A05·A21) */
export function EventRsvpRoster({ members, busy = false, disabled = false, onChange }: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<RsvpRosterFilter>("all");

  const options = [
    { value: "going", label: t("events.detail.going") },
    { value: "not_going", label: t("events.detail.notGoing") },
    { value: "maybe", label: t("events.detail.maybe") },
  ];

  const counts = useMemo(() => countRsvpRoster(members), [members]);
  const total = rsvpRosterTotal(counts);
  const visible = useMemo(() => filterRsvpRoster(members, query, filter), [members, query, filter]);
  const grouped = useMemo(() => groupRsvpRoster(visible), [visible]);
  const sections = filter === "all" ? RSVP_ROSTER_BUCKETS : [filter];

  const sectionTitle = (bucket: (typeof RSVP_ROSTER_BUCKETS)[number]) =>
    t(`events.detail.rosterSection.${bucket}`, { count: counts[bucket] });

  return (
    <View
      accessibilityLabel={t("events.detail.rosterTitle", { total })}
      style={{ gap: theme.space[3], marginTop: theme.space[2] }}
    >
      <Text accessibilityRole="header" style={{ ...theme.text.label, color: theme.colors.ink }}>
        {t("events.detail.rosterTitle", { total })}
      </Text>
      <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
        {t("events.detail.rosterSummary", {
          going: counts.going,
          waitlist: counts.waitlist,
          maybe: counts.maybe,
          notGoing: counts.not_going,
          none: counts.none,
          total,
        })}
      </Text>
      <SearchField
        value={query}
        onChangeText={setQuery}
        accessibilityLabel={t("events.detail.rosterSearch")}
        clearLabel={t("events.detail.rosterSearchClear")}
        placeholder={t("events.detail.rosterSearchPlaceholder")}
      />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.space[2] }}>
        {FILTERS.map((key) => (
          <Chip
            key={key}
            label={
              key === "all"
                ? t("events.detail.rosterFilterAll")
                : t(`events.detail.rosterFilter.${key}`)
            }
            selected={filter === key}
            accessibilityLabel={
              key === "all"
                ? t("events.detail.rosterFilterAll")
                : t(`events.detail.rosterFilter.${key}`)
            }
            onPress={() => setFilter(key)}
          />
        ))}
      </View>
      {members.length === 0 ? (
        <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
          {t("events.detail.noAttendees")}
        </Text>
      ) : visible.length === 0 ? (
        <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
          {t("events.detail.rosterEmptySearch")}
        </Text>
      ) : (
        sections.map((bucket) => {
          const rows = grouped[bucket];
          if (rows.length === 0) return null;
          return (
            <View key={bucket} style={{ gap: theme.space[3] }}>
              <Text
                accessibilityRole="header"
                style={{ ...theme.text.caption, color: theme.colors.inkMuted }}
              >
                {sectionTitle(bucket)}
              </Text>
              {rows.map((m) => {
                const segmentValue =
                  m.status === "waitlist"
                    ? "going"
                    : m.status === "going" || m.status === "not_going" || m.status === "maybe"
                      ? m.status
                      : "";
                const a11yName = m.is_placeholder
                  ? `${m.name}, ${t("roster.badgeNotJoined")}`
                  : m.name;
                return (
                  <View
                    key={m.user_id}
                    style={{ gap: theme.space[2] }}
                    accessibilityLabel={t("events.detail.rosterRow", { name: a11yName })}
                  >
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: theme.space[2],
                      }}
                    >
                      <Text
                        numberOfLines={1}
                        style={{
                          ...theme.text.label,
                          fontFamily: fontFamily.semibold,
                          color: theme.colors.ink,
                          flexShrink: 1,
                        }}
                      >
                        {m.name}
                      </Text>
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: theme.space[1],
                          flexShrink: 0,
                        }}
                      >
                        {m.is_placeholder ? (
                          <Badge label={t("roster.badgeNotJoined")} variant="warning-soft" />
                        ) : null}
                        {m.set_by_admin ? <Badge label={t("events.detail.adminSet")} /> : null}
                        {m.status === "waitlist" && m.waitlist_pos != null ? (
                          <Text style={{ ...theme.text.caption, color: theme.colors.warning }}>
                            {t("events.detail.waitlistPos", { pos: m.waitlist_pos })}
                          </Text>
                        ) : null}
                      </View>
                    </View>
                    <SegmentedControl
                      accessibilityLabel={t("events.detail.rosterSegment", { name: a11yName })}
                      options={options}
                      value={segmentValue}
                      disabled={busy || disabled}
                      onChange={(v) => onChange(m.user_id, v as Answer)}
                    />
                  </View>
                );
              })}
            </View>
          );
        })
      )}
    </View>
  );
}
